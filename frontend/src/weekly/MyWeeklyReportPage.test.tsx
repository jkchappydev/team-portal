import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listSpaces } from "../api/spaces";
import { getMyWeeklyReport, saveMyWeeklyReport } from "../api/weeklyReports";
import type { MyWeeklyReport } from "../api/weeklyReports";
import { showToast } from "../toast/toastStore";
import { MyWeeklyReportPage } from "./MyWeeklyReportPage";

vi.mock("../api/spaces", () => ({ listSpaces: vi.fn() }));
vi.mock("../api/weeklyReports", () => ({ getMyWeeklyReport: vi.fn(), saveMyWeeklyReport: vi.fn() }));
vi.mock("../toast/toastStore", () => ({ showToast: vi.fn() }));

const report = (extra: Partial<MyWeeklyReport> = {}): MyWeeklyReport => ({
  weekStart: "2026-11-30", status: "NONE", submittedAt: null, updatedAt: null, done: [], plan: [], issue: null,
  previousDone: [{ spaceId: 3, content: "회귀 테스트", progress: 100, documentId: null }],
  wbsTasks: [{ id: 5, name: "주간보고 기획", progress: 40, documentId: 7, spaceId: 3 }],
  editedPages: [{ id: 9, title: "배포 체크리스트", icon: null, spaceId: 3 }],
  ...extra,
});

describe("MyWeeklyReportPage", () => {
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
    vi.mocked(listSpaces).mockResolvedValue([{ id: 3, name: "팀 포털", description: null, documentCount: 0, homeDocumentId: null,
      kind: "PROJECT", section: "INTERNAL", icon: null, cover: null }]);
    vi.mocked(getMyWeeklyReport).mockResolvedValue(report());
    vi.mocked(saveMyWeeklyReport).mockImplementation((_week, body) => Promise.resolve(report({
      status: body.submit ? "SUBMITTED" : "DRAFT", submittedAt: body.submit ? "2026-12-02T07:02:00Z" : null,
      updatedAt: "2026-12-02T07:02:00Z", done: body.done, plan: body.plan, issue: body.issue })));
  });

  function renderPage() {
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={["/weekly-report/write?week=2026-11-30"]}>
            <Routes>
              <Route path="/weekly-report/write" element={<MyWeeklyReportPage />} />
              <Route path="/weekly-report" element={<div>모아보기 화면</div>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
  }

  it("지난주 진행 사항(진행률은 비움)과 수정한 페이지를 가져와 적은 내용을 저장으로 제출한다 (빈 줄은 빼고, 임시 저장 버튼 없음)", async () => {
    renderPage();
    expect(await screen.findByText("주간 업무 작성하기 · 11.30(월) – 12.4(금)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "회귀 테스트을 다음 주 진행 예정 사항에 추가" }));
    fireEvent.click(screen.getByRole("button", { name: "배포 체크리스트을 이번 주 진행 사항에 추가" }));
    // 일정 작업은 진행률까지 가져옴
    fireEvent.click(screen.getByRole("button", { name: "주간보고 기획을 이번 주 진행 사항에 추가" }));
    expect(screen.getAllByRole("button", { name: "추가됨" })).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("이번 주 진행 사항 1번 진행률"), { target: { value: "80" } });
    fireEvent.click(screen.getAllByRole("button", { name: "항목 추가" })[0]);
    fireEvent.change(screen.getByRole("textbox", { name: "이슈 · 요청" }), { target: { value: "서버 증설 필요" } });

    expect(screen.queryByRole("button", { name: "임시 저장" })).toBeNull();
    // 저장을 누르면 확인 창을 띄우고, 확인 창의 저장을 눌러야 저장
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("저장하시겠습니까?")).toBeTruthy();
    expect(saveMyWeeklyReport).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(saveMyWeeklyReport).toHaveBeenCalledWith("2026-11-30", {
      // 오른쪽 목록에서 가져온 항목은 그 페이지(일정은 일정이 든 문서)를 연결
      done: [{ spaceId: 3, content: "배포 체크리스트", progress: 80, documentId: 9 }, { spaceId: 3, content: "주간보고 기획", progress: 40, documentId: 7 }],
      plan: [{ spaceId: 3, content: "회귀 테스트", progress: null, documentId: null }],
      issue: "서버 증설 필요",
      submit: true,
    }));
    // 저장되면 알림을 띄우고 모아보기로 이동
    expect(await screen.findByText("모아보기 화면")).toBeTruthy();
    expect(showToast).toHaveBeenCalledWith("저장되었습니다");
    // 파일의 첫 테스트라 화면 첫 렌더가 무거워 Jenkins처럼 여러 테스트를 함께 돌리면 기본 5초를 넘음
  }, 15000);

  it("수정한 페이지가 프로젝트 본문이면 배지 옆에 프로젝트 본문으로 표시하고 그 문구로 추가한다", async () => {
    vi.mocked(listSpaces).mockResolvedValue([{ id: 3, name: "팀 포털", description: null, documentCount: 0, homeDocumentId: 9,
      kind: "PROJECT", section: "INTERNAL", icon: null, cover: null }]);
    vi.mocked(getMyWeeklyReport).mockResolvedValue(report({ wbsTasks: [], previousDone: [],
      editedPages: [{ id: 9, title: "팀 포털", icon: null, spaceId: 3 }, { id: 10, title: "배포 체크리스트", icon: null, spaceId: 3 }] }));
    renderPage();
    const list = await screen.findByRole("region", { name: "이번 주 수정한 페이지" });
    expect(await within(list).findByText("프로젝트 본문")).toBeTruthy();
    // 두 줄 모두 프로젝트 배지가 있고, 프로젝트 이름은 배지에만 나옴
    expect(within(list).getAllByText("팀 포털")).toHaveLength(2);
    fireEvent.click(within(list).getByRole("button", { name: "프로젝트 본문을 이번 주 진행 사항에 추가" }));
    expect((screen.getByLabelText("이번 주 진행 사항 1번 내용") as HTMLInputElement).value).toBe("프로젝트 본문");
  });

  it("등록된 프로젝트에 없는 일은 프로젝트 칸에서 기타를 고르고, 저장하면 프로젝트 없음으로 보낸다", async () => {
    // 선택 칸은 입력 칸과 목록이 같은 이름을 가져 입력 칸만 고름
    const projectInput = (name: string) => screen.getAllByLabelText(name).find((e) => e.tagName === "INPUT") as HTMLInputElement;
    vi.mocked(getMyWeeklyReport).mockResolvedValue(report({ status: "DRAFT", plan: [{ spaceId: null, content: "외부 회의", progress: null, documentId: null }] }));
    renderPage();
    // 저장된 프로젝트 없는 항목은 기타로 표시
    await waitFor(() => expect(projectInput("다음 주 진행 예정 사항 1번 프로젝트").value).toBe("기타"));
    // 새 줄은 고르기 전이라 비어 있음
    expect(projectInput("이번 주 진행 사항 1번 프로젝트").value).toBe("");
    fireEvent.click(projectInput("이번 주 진행 사항 1번 프로젝트"));
    const listbox = await waitFor(() => document.getElementById(projectInput("이번 주 진행 사항 1번 프로젝트").getAttribute("aria-controls")!)!);
    fireEvent.click(within(listbox).getByRole("option", { name: "기타", hidden: true }));
    expect(projectInput("이번 주 진행 사항 1번 프로젝트").value).toBe("기타");
    fireEvent.change(screen.getByLabelText("이번 주 진행 사항 1번 내용"), { target: { value: "자료 정리" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(saveMyWeeklyReport).toHaveBeenCalledWith("2026-11-30", expect.objectContaining({
      done: [{ spaceId: null, content: "자료 정리", progress: null, documentId: null }],
      plan: [{ spaceId: null, content: "외부 회의", progress: null, documentId: null }],
    })));
  });

  it("아무것도 쓰지 않으면 저장 버튼이 꺼져 있고, 한 줄이라도 쓰면 켜진다 (공백만 쓴 것은 쓴 것으로 보지 않음)", async () => {
    renderPage();
    const button = await screen.findByRole("button", { name: "저장" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    const input = screen.getByLabelText("이번 주 진행 사항 1번 내용");
    fireEvent.change(input, { target: { value: "   " } });
    expect(button.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "편집기 수정" } });
    expect(button.disabled).toBe(false);
  });

  it("저장한 보고의 내용을 모두 지우고 저장하면 미작성으로 바뀐다고 안내하고 미작성으로 돌린다", async () => {
    vi.mocked(getMyWeeklyReport).mockResolvedValue(report({ status: "SUBMITTED", submittedAt: "2026-12-02T07:02:00Z",
      updatedAt: "2026-12-02T07:02:00Z", done: [{ spaceId: null, content: "편집기 수정", progress: 100, documentId: null }] }));
    vi.mocked(saveMyWeeklyReport).mockResolvedValue(report());
    renderPage();
    fireEvent.change(await screen.findByLabelText("이번 주 진행 사항 1번 내용"), { target: { value: "" } });
    const button = screen.getByRole("button", { name: "저장" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("저장하시겠습니까?")).toBeTruthy();
    expect(within(dialog).getByText("미작성으로 변경됩니다.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(saveMyWeeklyReport).toHaveBeenCalledWith("2026-11-30", { done: [], plan: [], issue: null, submit: true }));
    expect(showToast).toHaveBeenCalledWith("저장되었습니다");
  });

  it("확인 창에서 취소하면 저장하지 않고 그대로 머문다", async () => {
    vi.mocked(getMyWeeklyReport).mockResolvedValue(report({ issue: "서버 증설 필요" }));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByText("저장하시겠습니까?")).toBeNull());
    expect(saveMyWeeklyReport).not.toHaveBeenCalled();
    expect(screen.getByText("주간 업무 작성하기 · 11.30(월) – 12.4(금)")).toBeTruthy();
  });
});
