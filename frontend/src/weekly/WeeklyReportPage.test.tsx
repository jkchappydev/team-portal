import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { moveMember } from "../api/members";
import { listSpaces } from "../api/spaces";
import { getTeamWeeklyReport } from "../api/weeklyReports";
import type { MemberWeeklyReport } from "../api/weeklyReports";
import { listWorkStatuses } from "../api/workStatuses";
import { useCurrentUser } from "../user/currentUser";
import { WeeklyReportPage } from "./WeeklyReportPage";

vi.mock("../api/members", async (original) => ({ ...(await original<typeof import("../api/members")>()), moveMember: vi.fn(async () => undefined) }));
vi.mock("../api/spaces", () => ({ listSpaces: vi.fn() }));
vi.mock("../api/weeklyReports", () => ({ getTeamWeeklyReport: vi.fn() }));
vi.mock("../api/workStatuses", () => ({ listWorkStatuses: vi.fn() }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));

const WEEK = "2026-11-30";

const member = (memberId: number, name: string, extra: Partial<MemberWeeklyReport> = {}): MemberWeeklyReport => ({
  memberId, name, jobRank: null, memberState: "ACTIVE", status: "NONE", submittedAt: null, done: [], plan: [], issue: null,
  previousPlanCount: 0, previousPlanDone: 0, ...extra,
});

describe("WeeklyReportPage", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    // 2026-12-02(수): 보고 주는 11-30
    vi.useFakeTimers({ now: new Date(2026, 11, 2, 12), toFake: ["Date"] });
    vi.mocked(listSpaces).mockResolvedValue([]);
    vi.mocked(listWorkStatuses).mockResolvedValue([]);
    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: WEEK, members: [
      member(1, "팀장"),
      member(2, "오태윤"),
      member(3, "한지우", { status: "DRAFT" }),
      // 퇴사한 주까지 남은 퇴사자: 일반 팀원처럼 보임 (퇴사 표시 없음)
      member(7, "퇴사자", { memberState: "DELETED" }),
      member(5, "임채원", { status: "SUBMITTED", submittedAt: "2026-12-02T03:00:00Z" }),
    ] });
  });
  afterEach(() => vi.useRealTimers());

  function renderPage(admin: boolean, path = `/weekly-report?week=${WEEK}`) {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "팀장", active: true, admin, developer: false }, me: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MantineProvider>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[path]}>
            <Routes><Route path="/weekly-report" element={<WeeklyReportPage />} /></Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
  }

  it("로딩 표시 뒤에 표가 나타나도 표와 머리글 크기를 재서 가로 스크롤 막대를 머리글 안에 둔다", async () => {
    const observed: Element[] = [];
    vi.stubGlobal("ResizeObserver", class {
      private readonly callback: () => void;
      constructor(callback: () => void) { this.callback = callback; }
      observe(el: Element) { observed.push(el); this.callback(); }
      unobserve() {}
      disconnect() {}
    });
    const rect = vi.spyOn(HTMLTableSectionElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 80 } as DOMRect);
    try {
      renderPage(true);
      await screen.findByText("프로젝트 - 이번 주 진행 사항");
      expect(observed).toContain(document.querySelector(".wr-team-wrap"));
      await waitFor(() => expect(document.querySelector<HTMLElement>(".wr-team-hbar")!.style.top).toBe("73px"));
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it.each([true, false])("손잡이로 팀원 순서를 바꾸고, 저장한 뒤 표를 다시 받는다 (관리자 %s)", async (admin) => {
    renderPage(admin);
    const handle = await screen.findByLabelText("한지우 순서 변경");
    const target = screen.getByText("오태윤").closest("tr")!;
    const transfer = { clearData: vi.fn(), setData: vi.fn(), effectAllowed: "move" };
    fireEvent.dragStart(handle, { dataTransfer: transfer });
    fireEvent.dragOver(target, { clientY: -1, dataTransfer: transfer });
    expect(target.getAttribute("data-member-drop")).toBe("before");
    fireEvent.drop(target, { clientY: -1, dataTransfer: transfer });

    await waitFor(() => expect(moveMember).toHaveBeenCalledWith(3, 2));
    await waitFor(() => expect(getTeamWeeklyReport).toHaveBeenCalledTimes(2));
  });

  it("제출 여부와 상관없이 미제출·작성 중 표시와 알림 버튼이 없다", async () => {
    renderPage(true);

    expect(await screen.findByText("오태윤")).toBeTruthy();
    expect(screen.getByText("퇴사자")).toBeTruthy();
    expect(screen.queryByText("미제출")).toBeNull();
    expect(screen.queryByText("작성 중")).toBeNull();
    expect(screen.queryByText("퇴사")).toBeNull();
    expect(screen.queryByRole("button", { name: /알림/ })).toBeNull();
  });

  it("주 이름을 누르면 달력에서 주를 골라 이동한다 (달력 밖에는 이번 주 버튼이 없음)", async () => {
    renderPage(true, "/weekly-report?week=2026-12-14");
    expect(await screen.findByText("2026년 12월 3주차")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "이번 주" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "주 선택" }));
    fireEvent.click(await screen.findByRole("button", { name: "2026-12-07 주로 이동" }));
    expect(await screen.findByText("2026년 12월 2주차")).toBeTruthy();
  });

  it("달력의 이번 주 버튼으로 이번 주로 돌아온다", async () => {
    renderPage(true, "/weekly-report?week=2026-12-14");
    fireEvent.click(await screen.findByRole("button", { name: "주 선택" }));
    // 지금은 2026-12-02(수)라 이번 주는 11.30 주
    fireEvent.click(await screen.findByRole("button", { name: "이번 주" }));
    // 두 달에 걸친 주는 " · " 앞뒤 조각이 따로 그려짐
    expect(await screen.findByText("2026년 11월 5주차")).toBeTruthy();
    expect(screen.getByText("12월 1주차")).toBeTruthy();
  });

  it("프로젝트 열은 적은 일이 없어도 사이드바 순서(내부 → 외부)로 모두 나온다", async () => {
    const space = (id: number, name: string, section: "INTERNAL" | "EXTERNAL") => ({ id, name, description: null, documentCount: 0,
      homeDocumentId: null, kind: "PROJECT" as const, section, icon: null, cover: null });
    vi.mocked(listSpaces).mockResolvedValue([space(2, "고객사 A", "EXTERNAL"), space(1, "팀 포털", "INTERNAL"), space(3, "서버 운영", "INTERNAL"),
      { ...space(4, "임시 페이지", "INTERNAL"), kind: "PAGE" as const }]);
    renderPage(true);
    await screen.findByRole("button", { name: "고객사 A" });
    const heads = () => [...document.querySelectorAll(".wr-team-table thead tr:nth-child(2) th")].map((th) => th.textContent);
    expect(heads()).toEqual(["팀 포털", "서버 운영", "고객사 A", "기타"]);
    // 페이지로 만든 공간은 열·필터 모두에 없음
    expect(screen.queryByRole("checkbox", { name: "임시 페이지" })).toBeNull();
    // 기타 열은 항목이 없어도 항상 맨 끝에 있음
    expect(screen.getByRole("checkbox", { name: "기타" })).toBeTruthy();
    // 체크를 풀면 그 프로젝트 열을 숨기고, 다시 체크하면 보임
    fireEvent.click(screen.getByRole("checkbox", { name: "서버 운영" }));
    expect(heads()).toEqual(["팀 포털", "고객사 A", "기타"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "서버 운영" }));
    expect(heads()).toEqual(["팀 포털", "서버 운영", "고객사 A", "기타"]);
    // 전체: 모두 보일 때 누르면 모두 숨기고, 다시 누르면 모두 보임
    fireEvent.click(screen.getByRole("checkbox", { name: "전체" }));
    expect(heads()).toEqual(["선택된 프로젝트가 없습니다."]);
    fireEvent.click(screen.getByRole("checkbox", { name: "전체" }));
    expect(heads()).toEqual(["팀 포털", "서버 운영", "고객사 A", "기타"]);
    // 묶음 체크: 내부 프로젝트를 누르면 내부 프로젝트만 모두 숨기고, 하나만 다시 보이면 반쯤 체크
    fireEvent.click(screen.getByRole("checkbox", { name: "내부 프로젝트" }));
    expect(heads()).toEqual(["고객사 A", "기타"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "팀 포털" }));
    expect(heads()).toEqual(["팀 포털", "고객사 A", "기타"]);
    expect(screen.getByRole("checkbox", { name: "내부 프로젝트" }).getAttribute("data-indeterminate")).toBe("true");
    // 일부만 보일 때 누르면 묶음 전체를 다시 보임
    fireEvent.click(screen.getByRole("checkbox", { name: "내부 프로젝트" }));
    expect(heads()).toEqual(["팀 포털", "서버 운영", "고객사 A", "기타"]);
  });

  it("표의 프로젝트 칸 업무 앞에 메인과 같은 진행 상태 배지를 붙인다 (진행률이 없거나 0%면 배지 없음)", async () => {
    const item = (content: string, progress: number | null) => ({ content, spaceId: 1, progress,
      documentId: null, documentTitle: null, followTitle: false } as unknown as MemberWeeklyReport["done"][number]);
    vi.mocked(listSpaces).mockResolvedValue([{ id: 1, name: "팀 포털", description: null, documentCount: 0, homeDocumentId: null,
      kind: "PROJECT" as const, section: "INTERNAL" as const, icon: null, cover: null }]);
    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: WEEK, members: [
      member(5, "임채원", { status: "SUBMITTED", done: [item("로그인 화면 수정", 60), item("배포 스크립트 정리", 100), item("회의 참석", null), item("자료 조사", 0)] }),
    ] });
    renderPage(true);
    const badgeOf = async (content: string) => {
      const row = (await screen.findByText(content)).closest(".mantine-Group-root");
      return row?.querySelector(".tone-badge")?.textContent ?? null;
    };
    expect(await badgeOf("로그인 화면 수정")).toBe("진행");
    expect(await badgeOf("배포 스크립트 정리")).toBe("완료");
    expect(await badgeOf("회의 참석")).toBeNull();
    expect(await badgeOf("자료 조사")).toBeNull();
    expect(screen.getByText("60%")).toBeTruthy();
  });

  it("좁은 화면은 표 대신 팀원별로 이번 주·다음 주 항목을 프로젝트 태그와 함께 보여준다", async () => {
    // 좁은 화면 미디어 쿼리만 맞음
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("max-width: 47.99em"), media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const item = (content: string, spaceId: number | null, progress: number | null = null) => ({ content, spaceId, progress,
        documentId: null, documentTitle: null, followTitle: false } as unknown as MemberWeeklyReport["done"][number]);
      vi.mocked(listSpaces).mockResolvedValue([{ id: 1, name: "팀 포털", description: null, documentCount: 0, homeDocumentId: null,
        kind: "PROJECT" as const, section: "INTERNAL" as const, icon: null, cover: null }]);
      vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: WEEK, members: [
        member(5, "임채원", { status: "SUBMITTED", done: [item("로그인 화면 수정", 1, 60)], plan: [item("배포 준비", null)],
          previousPlanCount: 4, previousPlanDone: 1 }),
        member(2, "오태윤"),
      ] });
      renderPage(true);
      expect(await screen.findByText("로그인 화면 수정")).toBeTruthy();
      expect(document.querySelector(".wr-team-table")).toBeNull();
      expect(screen.getByText("이번 주 진행 사항")).toBeTruthy();
      expect(screen.getByText("다음 주 진행 예정 사항")).toBeTruthy();
      const list = within(screen.getByRole("list", { name: "팀원별 주간 업무" }));
      expect(list.getByText("팀 포털")).toBeTruthy();
      expect(list.getByText("기타")).toBeTruthy();
      expect(screen.getByText("60%")).toBeTruthy();
      expect(screen.getByLabelText("지난주 진행 사항 1 / 4")).toBeTruthy();
      // 쓴 내용이 없는 팀원은 이름만, 작성 상태 문구는 없음
      expect(screen.getByText("오태윤")).toBeTruthy();
      expect(screen.queryByText("미작성")).toBeNull();
      // 프로젝트 고르기는 접혀 있다가 버튼으로 펼치고, 체크를 풀면 그 프로젝트의 이번 주 항목을 숨김
      fireEvent.click(screen.getByRole("button", { name: "프로젝트 고르기 (2 / 2 표시)" }));
      fireEvent.click(screen.getByLabelText("팀 포털"));
      expect(screen.queryByText("로그인 화면 수정")).toBeNull();
      fireEvent.click(screen.getByLabelText("팀 포털"));
    } finally {
      window.matchMedia = original;
    }
  });
});
