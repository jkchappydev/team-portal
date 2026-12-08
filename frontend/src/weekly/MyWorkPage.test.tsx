import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listSpaces } from "../api/spaces";
import { getMyWeeklyReportHistory } from "../api/weeklyReports";
import type { MyWeeklyReportEntry } from "../api/weeklyReports";
import { MyWorkPage } from "./MyWorkPage";

vi.mock("../api/spaces", () => ({ listSpaces: vi.fn() }));
vi.mock("../api/weeklyReports", () => ({ getMyWeeklyReportHistory: vi.fn() }));

const entry = (weekStart: string, extra: Partial<MyWeeklyReportEntry> = {}): MyWeeklyReportEntry => ({
  weekStart, status: "SUBMITTED", submittedAt: "2026-12-04T07:00:00Z", updatedAt: "2026-12-04T07:00:00Z",
  done: [], plan: [], issue: null, ...extra,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MantineProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter><MyWorkPage /></MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("MyWorkPage", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: new Date(2026, 11, 2, 12), toFake: ["Date"] });
    vi.mocked(listSpaces).mockResolvedValue([{ id: 1, name: "팀 포털", description: null, documentCount: 0, homeDocumentId: null,
      kind: "PROJECT", section: "INTERNAL", icon: null, cover: null }]);
  });

  it("내 주간 업무를 주별로 보여 주고, 작성하기·수정은 그 주 작성 화면으로 간다", async () => {
    vi.mocked(getMyWeeklyReportHistory).mockResolvedValueOnce({
      reports: [entry("2026-11-30", { done: [{ spaceId: 1, content: "편집기 수정", progress: 60 }], issue: "서버 증설 요청" })],
      nextBefore: "2026-11-30",
    }).mockResolvedValueOnce({ reports: [entry("2026-11-23", { status: "DRAFT", submittedAt: null })], nextBefore: null });
    renderPage();
    const week = await screen.findByRole("region", { name: /2026년 12월 1주차|2026년 11월 5주차/ });
    expect(within(week).getByText("편집기 수정")).toBeTruthy();
    expect(within(week).getByText("60%")).toBeTruthy();
    expect(within(week).getByText("서버 증설 요청")).toBeTruthy();
    expect(within(week).getByRole("link", { name: "수정" }).getAttribute("href")).toBe("/weekly-report/write?week=2026-11-30");
    expect(screen.getByRole("link", { name: "주간 업무 작성하기" }).getAttribute("href")).toBe("/weekly-report/write?week=2026-11-30");

    fireEvent.click(screen.getByRole("button", { name: "이전 주 더 보기" }));
    expect(await screen.findByText("임시 저장")).toBeTruthy();
    expect(getMyWeeklyReportHistory).toHaveBeenLastCalledWith("2026-11-30");
    expect(screen.queryByRole("button", { name: "이전 주 더 보기" })).toBeNull();
  });

  it("쓴 보고가 없으면 안내 문구를 보여 준다", async () => {
    vi.mocked(getMyWeeklyReportHistory).mockResolvedValue({ reports: [], nextBefore: null });
    renderPage();
    expect(await screen.findByText("작성한 주간 업무가 없습니다.")).toBeTruthy();
  });
});
