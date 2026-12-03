import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listSpaces } from "../api/spaces";
import { getMyWeeklyReport, saveMyWeeklyReport } from "../api/weeklyReports";
import type { MyWeeklyReport } from "../api/weeklyReports";
import { MyWeeklyReportPage } from "./MyWeeklyReportPage";

vi.mock("../api/spaces", () => ({ listSpaces: vi.fn() }));
vi.mock("../api/weeklyReports", () => ({ getMyWeeklyReport: vi.fn(), saveMyWeeklyReport: vi.fn() }));

const report = (extra: Partial<MyWeeklyReport> = {}): MyWeeklyReport => ({
  weekStart: "2026-11-30", status: "NONE", submittedAt: null, updatedAt: null, done: [], plan: [], issue: null,
  previousPlan: [{ spaceId: 3, content: "회귀 테스트", progress: null }],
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
            <Routes><Route path="/weekly-report/write" element={<MyWeeklyReportPage />} /></Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
  }

  it("지난주 계획과 수정한 페이지를 가져와 적은 내용을 저장하기로 제출한다 (빈 줄은 빼고, 임시 저장 버튼 없음)", async () => {
    renderPage();
    expect(await screen.findByText("내 주간보고 · 11.30(월) – 12.4(금)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "회귀 테스트을 다음 주 계획에 추가" }));
    fireEvent.click(screen.getByRole("button", { name: "배포 체크리스트을 한 일에 추가" }));
    // 일정 작업은 진행률까지 가져옴
    fireEvent.click(screen.getByRole("button", { name: "주간보고 기획을 한 일에 추가" }));
    expect(screen.getAllByRole("button", { name: "추가됨" })).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("한 일 1번 진행률"), { target: { value: "80" } });
    fireEvent.click(screen.getAllByRole("button", { name: "+ 항목 추가" })[0]);
    fireEvent.change(screen.getByRole("textbox", { name: "이슈 · 요청" }), { target: { value: "서버 증설 필요" } });

    expect(screen.queryByRole("button", { name: "임시 저장" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));
    await waitFor(() => expect(saveMyWeeklyReport).toHaveBeenCalledWith("2026-11-30", {
      done: [{ spaceId: 3, content: "배포 체크리스트", progress: 80 }, { spaceId: 3, content: "주간보고 기획", progress: 40 }],
      plan: [{ spaceId: 3, content: "회귀 테스트", progress: null }],
      issue: "서버 증설 필요",
      submit: true,
    }));
    // 저장한 뒤에도 같은 버튼으로 고쳐 다시 저장
    expect(await screen.findByText(/^저장함 · /)).toBeTruthy();
    expect(screen.getByRole("button", { name: "저장하기" })).toBeTruthy();
  });
});
