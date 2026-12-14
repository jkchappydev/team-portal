import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { waitForPage } from "../layout/waitForPage";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listNewCs } from "../api/cs";
import { listRecentDocuments } from "../api/documents";
import { listHolidays } from "../api/holidays";
import { getServerStatuses } from "../api/monitor";
import { listSpaces } from "../api/spaces";
import { listWorkStatuses } from "../api/workStatuses";
import { listRecentChanges, listUnreadChanges } from "../api/notifications";
import { getTeamWeeklyReport } from "../api/weeklyReports";
import type { MemberWeeklyReport } from "../api/weeklyReports";
import { readHighlightIds } from "../documents/changeHighlight";
import { formatStamp } from "../weekly/week";
import { MainPage } from "./MainPage";
import { thisWeekDays } from "./thisWeek";

vi.mock("../api/cs", () => ({ listNewCs: vi.fn() }));
vi.mock("../api/documents", () => ({ listRecentDocuments: vi.fn() }));
vi.mock("../api/holidays", () => ({ listHolidays: vi.fn() }));
vi.mock("../api/monitor", () => ({ getServerStatuses: vi.fn() }));
vi.mock("../api/spaces", () => ({ listSpaces: vi.fn() }));
vi.mock("../api/workStatuses", () => ({ listWorkStatuses: vi.fn() }));
vi.mock("../api/weeklyReports", () => ({ getTeamWeeklyReport: vi.fn() }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: () => ({ user: { id: 1, name: "나", team: "개발팀" }, me: null }) }));
vi.mock("../api/notifications", () => ({ listRecentChanges: vi.fn(() => Promise.resolve([])), listUnreadChanges: vi.fn() }));

// 이동한 페이지와 함께 넘겨받은 바뀐 블록 확인용
function DocumentRoute() {
  return <div>문서 화면 {readHighlightIds(useLocation().state).join(",")}</div>;
}

describe("MainPage", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => {
    vi.resetAllMocks();
    const days = thisWeekDays();
    vi.mocked(listWorkStatuses).mockResolvedValue([
      { id: 1, memberId: 1, memberName: "홍길동", type: "LEAVE", startDate: days[1].date, endDate: days[1].date, halfDayPeriod: null,
        startTime: null, endTime: null, place: null, content: null, label: "홍길동 연차" },
      { id: 2, memberId: 2, memberName: "김철수", type: "BUSINESS_TRIP", startDate: days[1].date, endDate: days[1].date, halfDayPeriod: null,
        startTime: null, endTime: null, place: "부산", content: null, label: "김철수 출장(부산)" },
    ]);
    vi.mocked(listHolidays).mockResolvedValue([]);
    vi.mocked(listSpaces).mockResolvedValue([]);
    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: "2026-11-30", members: [] });
    vi.mocked(listRecentDocuments).mockResolvedValue([
      { id: 9, spaceId: 3, spaceName: "개발", title: "배포 절차", icon: null, kind: "PAGE", updatedByName: "이영희", updatedAt: new Date().toISOString() },
    ]);
    vi.mocked(listNewCs).mockResolvedValue({ configured: true, items: [] });
    vi.mocked(getServerStatuses).mockResolvedValue([{ available: true, serverName: "포털 서버", osName: "Rocky Linux 8.10 (Green Obsidian)", kernel: "4.18.0-553.el8_10.x86_64",
      cpuPercent: 12, cpuCores: 4, memoryUsedBytes: 8 * 1024 ** 3, memoryTotalBytes: 16 * 1024 ** 3, uptimeSeconds: 3 * 86_400 + 7_200,
      disks: [{ name: "시스템", usedBytes: 95 * 1024 ** 3, totalBytes: 100 * 1024 ** 3 }], networkRxBytesPerSec: null, networkTxBytesPerSec: null, checkedAt: new Date().toISOString() }]);
  });
  afterEach(cleanup);

  async function renderPage() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MantineProvider>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={["/main"]}>
            <Routes>
              <Route path="/main" element={<MainPage />} />
              <Route path="/documents/:id" element={<DocumentRoute />} />
              <Route path="/monitoring" element={<div>모니터링 화면</div>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    await waitForPage();
  }

  it("이번 주 월~금 칸에 연차·출장 등 근무 상황을 보여주고, 빈 날은 없음으로 표시한다", async () => {
    await renderPage();
    const days = thisWeekDays();
    const tuesday = await screen.findByLabelText(`${days[1].month}/${days[1].day} (화)`);
    expect(await within(tuesday).findByTitle("홍길동 연차")).toBeTruthy();
    expect(within(tuesday).getByTitle("김철수 출장(부산)")).toBeTruthy();
    expect(within(screen.getByLabelText(`${days[0].month}/${days[0].day} (월)`)).getByText("없음")).toBeTruthy();
  });

  it("최근 수정된 게시글을 마지막 수정자와 함께 보여주고, 누르면 읽음 여부와 상관없이 마지막으로 고친 곳을 표시하며 그 페이지로 간다", async () => {
    vi.mocked(listRecentChanges).mockResolvedValueOnce(["b2", "b1"]);
    await renderPage();
    expect(await screen.findByRole("region", { name: "최근 수정된 게시글" })).toBeTruthy();
    const post = await screen.findByText("배포 절차");
    expect(screen.getByText("개발 · 이영희 · 방금 전")).toBeTruthy();
    fireEvent.click(post);
    expect(await screen.findByText("문서 화면 b2,b1")).toBeTruthy();
    expect(listUnreadChanges).not.toHaveBeenCalled();
  });

  it("최근 CS를 상태·요청자·등록 시각과 함께(담당자 제외) 보여주고 CS 시스템 상세 화면을 새 탭으로 연결한다", async () => {
    const now = new Date().toISOString();
    vi.mocked(listNewCs).mockResolvedValue({ configured: true, items: [
      { id: 3, title: "로그인 오류", groupName: "A기관", requesterName: "홍길동", managerName: null, status: "REQS", statusName: "요청",
        createdAt: now, detailUrl: "https://cs.example.com/detail?boardKey=3" },
      { id: 2, title: "계정 초기화", groupName: "A기관", requesterName: "김영희", managerName: "이철수", status: "COMP", statusName: "완료",
        createdAt: now, detailUrl: "https://cs.example.com/detail?boardKey=2" },
    ] });
    await renderPage();
    const panel = screen.getByRole("region", { name: "신규 CS" });
    const link = (await within(panel).findByText("로그인 오류")).closest("a")!;
    expect(link.getAttribute("href")).toBe("https://cs.example.com/detail?boardKey=3");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(within(link).getByText("요청")).toBeTruthy();
    expect(within(link).getByText("홍길동 · 방금 전")).toBeTruthy();
    const done = within(panel).getByText("계정 초기화").closest("a")!;
    expect(within(done).getByText("완료")).toBeTruthy();
    expect(within(done).getByText("김영희 · 방금 전")).toBeTruthy();
  });

  it("최근 수정된 게시글과 신규 CS는 최근 5개만 보여준다", async () => {
    const now = new Date().toISOString();
    vi.mocked(listRecentDocuments).mockResolvedValue(Array.from({ length: 7 }, (_, i) => (
      { id: 100 + i, spaceId: 3, spaceName: "개발", title: `게시글 ${i + 1}`, icon: null, kind: "PAGE" as const, updatedByName: "이영희", updatedAt: now })));
    vi.mocked(listNewCs).mockResolvedValue({ configured: true, items: Array.from({ length: 7 }, (_, i) => (
      { id: 200 + i, title: `CS ${i + 1}`, groupName: "A기관", requesterName: "홍길동", managerName: null, status: "PROG", statusName: "진행",
        createdAt: now, detailUrl: `https://cs.example.com/detail?boardKey=${200 + i}` })) });
    await renderPage();
    const posts = screen.getByRole("region", { name: "최근 수정된 게시글" });
    expect(await within(posts).findByText("게시글 5")).toBeTruthy();
    expect(within(posts).queryByText("게시글 6")).toBeNull();
    const cs = screen.getByRole("region", { name: "신규 CS" });
    expect(await within(cs).findByText("CS 5")).toBeTruthy();
    expect(within(cs).queryByText("CS 6")).toBeNull();
  });

  it("요청 상태(새로 접수된) CS에만 N 표시를 붙인다", async () => {
    const now = new Date().toISOString();
    vi.mocked(listNewCs).mockResolvedValue({ configured: true, items: [
      { id: 3, title: "새 문의", groupName: null, requesterName: "홍길동", managerName: null, status: "REQS", statusName: "요청",
        createdAt: now, detailUrl: "https://cs.example.com/detail?boardKey=3" },
      { id: 2, title: "진행 문의", groupName: null, requesterName: "홍길동", managerName: "이철수", status: "PROG", statusName: "진행중",
        createdAt: now, detailUrl: "https://cs.example.com/detail?boardKey=2" },
    ] });
    await renderPage();
    const panel = screen.getByRole("region", { name: "신규 CS" });
    expect(within((await within(panel).findByText("새 문의")).closest("a")!).getByAltText("새로 접수된 CS")).toBeTruthy();
    expect(within(within(panel).getByText("진행 문의").closest("a")!).queryByAltText("새로 접수된 CS")).toBeNull();
  });

  it("CS가 없으면 없다고 안내한다", async () => {
    await renderPage();
    expect(await within(screen.getByRole("region", { name: "신규 CS" })).findByText("신규 CS가 없습니다.")).toBeTruthy();
  });

  it("CS 연동 설정이 없으면 미설정 안내를 보여준다", async () => {
    vi.mocked(listNewCs).mockResolvedValue({ configured: false, items: [] });
    await renderPage();
    expect(await within(screen.getByRole("region", { name: "신규 CS" })).findByText("CS 시스템 연동 설정이 없습니다.")).toBeTruthy();
  });

  it("신규 CS 조회에 실패하면 오류를 보여준다", async () => {
    vi.mocked(listNewCs).mockRejectedValue(new Error("CS 시스템에서 목록을 가져오지 못했습니다."));
    await renderPage();
    expect(await within(screen.getByRole("region", { name: "신규 CS" })).findByText("신규 CS를 불러오지 못했습니다.")).toBeTruthy();
  });

  it("이번 주 주간 업무는 내 보고 상태와 팀원이 적은 한 일을 프로젝트별로 보여준다", async () => {
    const member = (memberId: number, name: string, extra: Partial<MemberWeeklyReport>): MemberWeeklyReport => ({
      memberId, name, jobRank: null, memberState: "ACTIVE", status: "NONE", submittedAt: null, done: [], plan: [], issue: null,
      previousPlanCount: 0, previousPlanDone: 0, ...extra });
    vi.mocked(listSpaces).mockResolvedValue([{ id: 3, name: "팀 포털", description: null, documentCount: 0, homeDocumentId: null,
      kind: "PROJECT", section: "INTERNAL", icon: null, cover: null }]);
    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: "2026-11-30", members: [
      member(1, "나", { status: "DRAFT", done: [{ spaceId: 3, content: "편집기 수정", progress: 100, documentId: null }] }),
      member(2, "홍길동", { status: "SUBMITTED", done: [{ spaceId: 3, content: "회귀 테스트", progress: 80, documentId: null }], issue: "서버 증설 필요" }),
      member(3, "김철수", { status: "SUBMITTED", done: [{ spaceId: 3, content: "진행률 미기입", progress: null, documentId: null }, { spaceId: 3, content: "시작 전 일정", progress: 0, documentId: null }] }),
    ] });
    await renderPage();
    const panel = screen.getByRole("region", { name: "이번 주 주간 업무" });
    expect(await within(panel).findByText("작성 중")).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "작성하기" })).toBeTruthy();
    expect(within(panel).getByText("이슈·요청 1건")).toBeTruthy();
    expect(within(panel).getByText("팀 포털")).toBeTruthy();
    expect(within(panel).getByText("편집기 수정")).toBeTruthy();
    expect(within(panel).getByText("진행")).toBeTruthy();
    expect(within(panel).getByText("80%")).toBeTruthy();
    // 진행률을 적지 않았거나 0%면 진행 상태 배지와 % 없이 내용만
    for (const content of ["진행률 미기입", "시작 전 일정"]) {
      const line = within(panel).getByText(content).closest(".mantine-Group-root") as HTMLElement;
      expect(within(line).queryByText(/^(진행|완료)$/)).toBeNull();
      expect(line.textContent).not.toContain("%");
    }
    expect(within(panel).getAllByText("완료")).toHaveLength(1);
  });

  it("이번 주 주간 업무의 내 상태는 미작성이면 빨간 배지와 작성하기, 저장했으면 작성 완료·시각과 수정하기를 보여준다", async () => {
    const member = (memberId: number, extra: Partial<MemberWeeklyReport>): MemberWeeklyReport => ({
      memberId, name: "나", jobRank: null, memberState: "ACTIVE", status: "NONE", submittedAt: null, done: [], plan: [], issue: null,
      previousPlanCount: 0, previousPlanDone: 0, ...extra });
    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: "2026-11-30", members: [member(1, {})] });
    await renderPage();
    let panel = screen.getByRole("region", { name: "이번 주 주간 업무" });
    expect(await within(panel).findByText("미작성")).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "작성하기" })).toBeTruthy();
    cleanup();

    vi.mocked(getTeamWeeklyReport).mockResolvedValue({ weekStart: "2026-11-30", members: [
      member(1, { status: "SUBMITTED", submittedAt: "2026-12-03T06:50:00Z" })] });
    await renderPage();
    panel = screen.getByRole("region", { name: "이번 주 주간 업무" });
    expect(await within(panel).findByText("작성 완료")).toBeTruthy();
    expect(within(panel).getByText(formatStamp("2026-12-03T06:50:00Z"))).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "수정하기" })).toBeTruthy();
  });

  it("모니터링은 서버마다 한 줄에 CPU·메모리·디스크 사용률 막대를 보여주고, 코어 수·용량은 마우스를 올리면 보인다", async () => {
    await renderPage();
    const panel = screen.getByRole("region", { name: "모니터링" });
    expect(await within(panel).findByText("포털 서버")).toBeTruthy();
    const meters = within(panel).getAllByRole("meter");
    expect(meters.map((m) => m.getAttribute("aria-label"))).toEqual(["포털 서버 CPU 사용률", "포털 서버 MEMORY 사용률", "포털 서버 DISK (시스템) 사용률"]);
    expect(meters.map((m) => m.getAttribute("aria-valuenow"))).toEqual(["12", "50", "95"]);
    // 90% 이상은 빨간 막대
    expect(meters[2].querySelector("[data-level]")?.getAttribute("data-level")).toBe("danger");
    expect(meters[0].parentElement?.getAttribute("title")).toBe("4코어");
    expect(meters[1].parentElement?.getAttribute("title")).toBe("8.0GB / 16.0GB");
    // 디스크는 이름을 같이 보여 줌
    expect(meters[2].parentElement?.getAttribute("title")).toBe("시스템 95.0GB / 100GB");
    expect(within(meters[2].parentElement!).getByText("시스템")).toBeTruthy();
  });

  it("디스크가 여럿이면 디스크마다 이름과 사용률 막대를 한 줄씩 보여준다", async () => {
    vi.mocked(getServerStatuses).mockResolvedValue([{ available: true, serverName: "포털 서버", osName: null, kernel: null, cpuPercent: 12, cpuCores: 4,
      memoryUsedBytes: null, memoryTotalBytes: null, uptimeSeconds: null,
      disks: [{ name: "/", usedBytes: 1 * 1024 ** 3, totalBytes: 4 * 1024 ** 3 }, { name: "/var", usedBytes: 3 * 1024 ** 3, totalBytes: 4 * 1024 ** 3 }],
      networkRxBytesPerSec: null, networkTxBytesPerSec: null, checkedAt: new Date().toISOString() }]);
    await renderPage();
    const panel = screen.getByRole("region", { name: "모니터링" });
    const root = await within(panel).findByRole("meter", { name: "포털 서버 DISK (/) 사용률" });
    const varDisk = within(panel).getByRole("meter", { name: "포털 서버 DISK (/var) 사용률" });
    expect(root.getAttribute("aria-valuenow")).toBe("25");
    expect(varDisk.getAttribute("aria-valuenow")).toBe("75");
    expect(varDisk.parentElement?.getAttribute("title")).toBe("/var 3.0GB / 4.0GB");
    expect(within(varDisk.parentElement!).getByText("/var")).toBeTruthy();
    // 메모리를 읽지 못하면 -
    expect(within(panel).getByRole("meter", { name: "포털 서버 MEMORY 사용률" }).getAttribute("aria-valuenow")).toBeNull();
  });

  it("서버를 고르지 않고 모든 서버를 한 줄씩 보이며, 연결 안 된 서버는 안내하고 IP는 마우스를 올리면 보인다", async () => {
    const base = { osName: null, kernel: null, cpuCores: 4, memoryUsedBytes: null, memoryTotalBytes: null, uptimeSeconds: null,
      disks: [], networkRxBytesPerSec: null, networkTxBytesPerSec: null, checkedAt: new Date().toISOString() };
    vi.mocked(getServerStatuses).mockResolvedValue([
      { ...base, available: true, serverName: "10.0.0.1 (개발서버)", cpuPercent: 10 },
      { ...base, available: true, serverName: "10.0.0.2 (스쿨북스)", cpuPercent: 85 },
      { ...base, available: false, serverName: "10.0.0.3 (바로비)", cpuPercent: null },
    ]);
    await renderPage();
    const panel = screen.getByRole("region", { name: "모니터링" });
    expect((await within(panel).findByRole("meter", { name: "개발서버 CPU 사용률" })).getAttribute("aria-valuenow")).toBe("10");
    const school = within(panel).getByRole("meter", { name: "스쿨북스 CPU 사용률" });
    expect(school.getAttribute("aria-valuenow")).toBe("85");
    expect(school.querySelector("[data-level]")?.getAttribute("data-level")).toBe("warn");
    const offline = within(panel).getByRole("button", { name: "10.0.0.3 (바로비) Offline 자세히" });
    expect(within(offline).getByText("연결 안 됨")).toBeTruthy();
    expect(within(panel).queryByText("10.0.0.2")).toBeNull();
    expect(within(panel).getByText("스쿨북스").parentElement?.getAttribute("title")).toBe("스쿨북스 (10.0.0.2)");
    // 서버 고르기 버튼은 없음
    expect(within(panel).queryByRole("group", { name: "서버 선택" })).toBeNull();
  });

  it("서버 줄을 누르면 그 서버를 고른 채로 모니터링 상세 화면으로 간다", async () => {
    const base = { osName: null, kernel: null, cpuCores: 4, memoryUsedBytes: null, memoryTotalBytes: null, uptimeSeconds: null,
      disks: [], networkRxBytesPerSec: null, networkTxBytesPerSec: null, checkedAt: new Date().toISOString() };
    vi.mocked(getServerStatuses).mockResolvedValue([
      { ...base, available: true, serverName: "10.0.0.1 (개발서버)", cpuPercent: 10 },
      { ...base, available: true, serverName: "10.0.0.2 (스쿨북스)", cpuPercent: 20 },
    ]);
    localStorage.removeItem("monitor-selected-server");
    await renderPage();
    const panel = screen.getByRole("region", { name: "모니터링" });
    fireEvent.click(await within(panel).findByRole("button", { name: "10.0.0.2 (스쿨북스) Online 자세히" }));
    expect(await screen.findByText("모니터링 화면")).toBeTruthy();
    expect(localStorage.getItem("monitor-selected-server")).toBe("10.0.0.2 (스쿨북스)");
  });

  it("좁은 화면은 근무 현황을 요일별 한 줄로 보이고 준비 중 칸도 그대로 보인다", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      await renderPage();
      const days = thisWeekDays();
      const tuesday = await screen.findByLabelText(`${days[1].month}/${days[1].day} (화)`);
      expect(await within(tuesday).findByTitle("홍길동 연차")).toBeTruthy();
      // 근무 상황표 목록처럼 날짜 숫자와 요일을 따로 보이고, 빈 날은 비워 둠
      const monday = screen.getByLabelText(`${days[0].month}/${days[0].day} (월)`);
      expect(within(monday).getByText(String(days[0].day))).toBeTruthy();
      expect(within(monday).getByText("월")).toBeTruthy();
      expect(within(monday).queryByText("없음")).toBeNull();
      // 준비 중 칸도 넓은 화면과 같이 보임
      expect(screen.getByRole("region", { name: "이번 주 주간 업무" })).toBeTruthy();
      expect(screen.getByRole("region", { name: "모니터링" })).toBeTruthy();
    } finally {
      window.matchMedia = original;
    }
  });
});
