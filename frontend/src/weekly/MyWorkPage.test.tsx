import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    Element.prototype.scrollIntoView ??= () => {};
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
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
    vi.mocked(getMyWeeklyReportHistory).mockResolvedValue({ year: 2026, years: [2026],
      reports: [entry("2026-11-30", { done: [{ spaceId: 1, content: "편집기 수정", progress: 60, documentId: null }], issue: "서버 증설 요청" })] });
    renderPage();
    const week = await screen.findByRole("article", { name: /2026년 12월 1주차|2026년 11월 5주차/ });
    expect(within(week).getByText("편집기 수정")).toBeTruthy();
    expect(within(week).getByText("60%")).toBeTruthy();
    expect(within(week).getByText("서버 증설 요청")).toBeTruthy();
    // 제출은 평소 상태라 배지 없음, 기간은 앱 공통 날짜 형식
    expect(screen.queryByText("제출")).toBeNull();
    expect(within(week).getByText("11/30(월) ~ 12/4(금)")).toBeTruthy();
    expect(within(week).getByRole("link", { name: "수정" }).getAttribute("href")).toBe("/weekly-report/write?week=2026-11-30");
    expect(screen.getByRole("link", { name: "주간 업무 작성하기" }).getAttribute("href")).toBe("/weekly-report/write?week=2026-11-30");

  });

  it("왼쪽 주차 목록에서 고른 주의 내용을 오른쪽에 보여 준다 (처음엔 가장 최근 주)", async () => {
    vi.mocked(getMyWeeklyReportHistory).mockResolvedValue({
      reports: [
        entry("2026-11-30", { done: [{ spaceId: 1, content: "최근 주 작업", progress: 100, documentId: null }] }),
        entry("2026-11-23", { done: [{ spaceId: 1, content: "지난 주 작업", progress: 100, documentId: null }] }),
      ],
      year: 2026, years: [2026],
    });
    renderPage();
    expect(await screen.findByText("최근 주 작업")).toBeTruthy();
    expect(screen.queryByText("지난 주 작업")).toBeNull();

    const list = screen.getByRole("navigation", { name: "주차 목록" });
    const rows = within(list).getAllByRole("button");
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    fireEvent.click(rows[1]);
    expect(await screen.findByText("지난 주 작업")).toBeTruthy();
    expect(screen.queryByText("최근 주 작업")).toBeNull();
    expect(rows[1].getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("link", { name: "수정" }).getAttribute("href")).toBe("/weekly-report/write?week=2026-11-23");
  });

  it("주차 목록은 한 해씩 월별로 묶어 보여 주고, 연도를 바꾸면 그 해의 가장 최근 주를 보여 준다", async () => {
    vi.mocked(getMyWeeklyReportHistory).mockImplementation(async (year) => year === 2025
      ? { year: 2025, years: [2026, 2025], reports: [entry("2025-12-22", { done: [{ spaceId: 1, content: "작년 작업", progress: 100, documentId: null }] })] }
      : { year: 2026, years: [2026, 2025], reports: [
        entry("2026-11-30", { done: [{ spaceId: 1, content: "최근 주 작업", progress: 100, documentId: null }] }),
        entry("2026-11-23", { status: "DRAFT", submittedAt: null }),
        entry("2026-10-26"),
      ] });
    renderPage();
    expect(await screen.findByText("최근 주 작업")).toBeTruthy();
    const list = screen.getByRole("navigation", { name: "주차 목록" });
    // 그 주 월요일이 속한 달로 묶고, 줄 제목에서는 달 이름을 뺌
    expect(within(within(list).getByRole("region", { name: "11월" })).getAllByRole("button")).toHaveLength(2);
    expect(within(within(list).getByRole("region", { name: "10월" })).getAllByRole("button")).toHaveLength(1);
    expect(within(list).getByText("4주차")).toBeTruthy();

    fireEvent.click(within(list).getAllByLabelText("연도 선택").find((el) => el.tagName === "INPUT")!);
    await waitFor(() => expect(Array.from(document.querySelectorAll("[data-combobox-option]")).some((o) => o.textContent === "2025년")).toBe(true));
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "2025년")!);
    expect(await screen.findByText("작년 작업")).toBeTruthy();
    expect(getMyWeeklyReportHistory).toHaveBeenLastCalledWith(2025);
    expect(screen.getByRole("link", { name: "수정" }).getAttribute("href")).toBe("/weekly-report/write?week=2025-12-22");
  });

  it("쓴 보고가 없으면 안내 문구를 보여 준다", async () => {
    vi.mocked(getMyWeeklyReportHistory).mockResolvedValue({ year: 2026, years: [], reports: [] });
    renderPage();
    expect(await screen.findByText("작성한 주간 업무가 없습니다.")).toBeTruthy();
  });
});
