import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listSpaces } from "../api/spaces";
import { getTeamWeeklyReport } from "../api/weeklyReports";
import type { MemberWeeklyReport } from "../api/weeklyReports";
import { listWorkStatuses } from "../api/workStatuses";
import { useCurrentUser } from "../user/currentUser";
import { WeeklyReportPage } from "./WeeklyReportPage";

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
  });
});
