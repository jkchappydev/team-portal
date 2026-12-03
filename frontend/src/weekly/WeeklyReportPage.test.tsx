import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listSpaces } from "../api/spaces";
import { getTeamWeeklyReport, sendWeeklyReportReminder } from "../api/weeklyReports";
import type { MemberWeeklyReport } from "../api/weeklyReports";
import { listWorkStatuses } from "../api/workStatuses";
import { useCurrentUser } from "../user/currentUser";
import { WEEKLY_REPORT_REMINDERS_KEY } from "../notifications/useMarkDocumentRead";
import { formatStamp } from "./week";
import { WeeklyReportPage } from "./WeeklyReportPage";

vi.mock("../api/spaces", () => ({ listSpaces: vi.fn() }));
vi.mock("../api/weeklyReports", () => ({ getTeamWeeklyReport: vi.fn(), sendWeeklyReportReminder: vi.fn() }));
vi.mock("../api/notifications", () => ({ listWeeklyReportReminders: vi.fn(() => Promise.resolve([])) }));
vi.mock("../api/workStatuses", () => ({ listWorkStatuses: vi.fn() }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));
vi.mock("../toast/toastStore", () => ({ showToast: vi.fn() }));

const WEEK = "2026-11-30";

const member = (memberId: number, name: string, extra: Partial<MemberWeeklyReport> = {}): MemberWeeklyReport => ({
  memberId, name, jobRank: null, memberState: "ACTIVE", status: "NONE", submittedAt: null, done: [], plan: [], issue: null,
  previousPlanCount: 0, previousPlanDone: 0, remindedAt: null, remindedToday: false, ...extra,
});

describe("WeeklyReportPage 미제출 알림", () => {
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
    vi.mocked(sendWeeklyReportReminder).mockResolvedValue();
    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: WEEK, members: [
      member(1, "팀장"),
      member(2, "오태윤"),
      member(3, "한지우", { status: "DRAFT" }),
      member(4, "정민재", { remindedAt: "2026-12-02T03:00:00Z", remindedToday: true }),
      // 퇴사한 주까지 남은 퇴사자: 일반 팀원처럼 보이되 알림 버튼 없음
      member(7, "퇴사자", { memberState: "DELETED" }),
      // 어제 보낸 팀원은 오늘 다시 보낼 수 있음
      member(6, "윤서아", { remindedAt: "2026-12-01T03:00:00Z" }),
      member(5, "임채원", { status: "SUBMITTED", submittedAt: "2026-12-02T03:00:00Z" }),
    ] });
  });
  afterEach(() => vi.useRealTimers());

  function renderPage(admin: boolean, path = `/weekly-report?week=${WEEK}`, developer = false) {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "팀장", active: true, admin, developer }, me: null });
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
    return client;
  }

  it("관리자는 미제출·작성 중 팀원에게 알림을 보내고, 오늘 보낸 팀원만 알림 보냄으로 보인다", async () => {
    const client = renderPage(true);

    const nudge = await screen.findByRole("button", { name: "미제출, 오태윤에게 작성 알림 보내기" });
    expect(screen.getByRole("button", { name: "작성 중, 한지우에게 작성 알림 보내기" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("알림 보냄");
    expect(screen.getByRole("button", { name: "미제출, 윤서아에게 작성 알림 보내기" }).getAttribute("title"))
      .toBe(`마지막 알림 ${formatStamp("2026-12-01T03:00:00Z")}`);
    expect(screen.getByText("퇴사자")).toBeTruthy();
    expect(screen.queryByText("퇴사")).toBeNull();
    expect(screen.queryByRole("button", { name: /퇴사자에게/ })).toBeNull();
    // 본인과 제출한 팀원에게는 버튼 없음
    expect(screen.queryByRole("button", { name: /팀장에게/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /임채원에게/ })).toBeNull();

    const invalidate = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(nudge);
    await waitFor(() => expect(sendWeeklyReportReminder).toHaveBeenCalledWith(WEEK, 2));
    // 보낸 뒤 모아보기를 다시 불러옴
    await waitFor(() => expect(getTeamWeeklyReport).toHaveBeenCalledTimes(2));
    // 다른 팀원에게 보낸 경우 내 종 목록은 다시 부르지 않음
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: WEEKLY_REPORT_REMINDERS_KEY });
  });

  it("개발자 권한이 있는 관리자는 확인용으로 본인에게도 보낼 수 있다", async () => {
    const client = renderPage(true, `/weekly-report?week=${WEEK}`, true);
    const invalidate = vi.spyOn(client, "invalidateQueries");

    fireEvent.click(await screen.findByRole("button", { name: "미제출, 팀장에게 작성 알림 보내기" }));
    await waitFor(() => expect(sendWeeklyReportReminder).toHaveBeenCalledWith(WEEK, 1));
    // 본인에게 보내면 종 목록을 바로 다시 불러옴
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: WEEKLY_REPORT_REMINDERS_KEY }));
  });

  it("관리자가 아니면 미제출 표시만 보이고 버튼은 없다", async () => {
    renderPage(false);

    expect(await screen.findByText("오태윤")).toBeTruthy();
    expect(screen.getAllByText("미제출").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /작성 알림 보내기/ })).toBeNull();
  });

  it("아직 오지 않은 주에는 알림 버튼을 두지 않는다", async () => {
    renderPage(true, "/weekly-report?week=2026-12-07");

    expect(await screen.findByText("오태윤")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /작성 알림 보내기/ })).toBeNull();
  });
});
