import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentUpdatesBell } from "./DocumentUpdatesBell";
import {
  listDocumentUpdates, listUnreadChanges, listWeeklyReportReminders, listWorkStatusNotices, markAllDocumentUpdatesRead,
  markAllWeeklyReportRemindersRead, markAllWorkStatusNoticesRead, markWeeklyReportReminderRead, markWorkStatusNoticeRead,
} from "../api/notifications";
import { readHighlightIds } from "../documents/changeHighlight";
import { formatRelative, isProjectHome, updatePath } from "./updateFormat";
import type { SpaceDto } from "../api/spaces";
import { useCurrentUser } from "../user/currentUser";
import { countPendingSignups } from "../api/admin";

const update = (id: number, title: string, kind: "PAGE" | "FILE" = "PAGE", mentioned = false) => ({
  id, spaceId: 1, spaceName: "스쿨북스", title, icon: null, updatedByName: "김동료",
  updatedAt: new Date(Date.now() - 5 * 60_000).toISOString(), parentId: null, kind, fileUrl: null, mentioned,
});

vi.mock("../api/notifications", () => ({
  listDocumentUpdates: vi.fn(),
  listWorkStatusNotices: vi.fn(),
  listUnreadChanges: vi.fn(() => Promise.resolve([])),
  markWorkStatusNoticeRead: vi.fn(() => Promise.resolve()),
  markAllWorkStatusNoticesRead: vi.fn(() => Promise.resolve()),
  markAllDocumentUpdatesRead: vi.fn(() => Promise.resolve()),
  listWeeklyReportReminders: vi.fn(),
  markWeeklyReportReminderRead: vi.fn(() => Promise.resolve()),
  markAllWeeklyReportRemindersRead: vi.fn(() => Promise.resolve()),
}));

const notice = (id: number, label: string, action: "CREATED" | "UPDATED" | "DELETED" = "CREATED") => ({
  id, action, label, startDate: "2026-12-03", endDate: "2026-12-04", actorName: "김동료",
  createdAt: new Date(Date.now() - 2 * 60_000).toISOString(),
});

// 이동한 페이지와 함께 넘겨받은 바뀐 블록 확인용
function DocumentRoute() {
  const location = useLocation();
  return <div>페이지 화면 {readHighlightIds(location.state).join(",")}</div>;
}

// 이동한 주간보고 작성 화면 주소 확인용
function WeeklyWriteRoute() {
  const location = useLocation();
  return <div>내 보고 작성 {location.search}</div>;
}

// 이동한 근무 상황표 주소 확인용
function WorkStatusRoute() {
  const location = useLocation();
  return <div>근무 상황표 {location.search}</div>;
}
vi.mock("../api/spaces", () => ({
  listSpaces: () => Promise.resolve([{ id: 1, name: "스쿨북스", description: null, documentCount: 1, homeDocumentId: 10, kind: "PROJECT", icon: null, cover: null }]),
}));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));
vi.mock("../api/admin", () => ({ countPendingSignups: vi.fn() }));

describe("DocumentUpdatesBell", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    // jsdom에 없는 크기 감시 기능 (목록 스크롤 영역이 사용)
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "팀원", active: true, admin: false }, me: null });
    vi.mocked(listWorkStatusNotices).mockResolvedValue({ enabled: false, items: [] });
    vi.mocked(listWeeklyReportReminders).mockResolvedValue([]);
  });

  function renderBell() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MantineProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/"]}>
            <Routes>
              <Route path="/" element={<DocumentUpdatesBell />} />
              <Route path="/documents/:id" element={<DocumentRoute />} />
              <Route path="/members" element={<div>팀원 화면</div>} />
              <Route path="/work-status" element={<WorkStatusRoute />} />
              <Route path="/weekly-report/write" element={<WeeklyWriteRoute />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    return queryClient;
  }

  // 종 위 빨간 점 (숫자 없음)
  const dot = () => document.querySelector(".mantine-Indicator-indicator");

  it("새 알림은 숫자 없이 빨간 점으로 보이고, 종을 열면 점이 사라지며 목록에서 해당 페이지로 이동한다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차"), update(14, "회의록")]);
    renderBell();

    await waitFor(() => expect(dot()).not.toBeNull());
    expect(dot()!.textContent).toBe("");
    fireEvent.click(screen.getByLabelText("수정 알림"));
    expect(await screen.findByText("최근 수정된 게시글")).toBeTruthy();
    expect(dot()).toBeNull();
    expect(screen.getAllByText("스쿨북스 · 김동료 · 5분 전")).toHaveLength(2);

    fireEvent.click(screen.getByText(/배포 절차/));
    expect(await screen.findByText(/^페이지 화면/)).toBeTruthy();
  });

  it("알림을 누르면 확인하지 않은 바뀐 블록을 받아 페이지로 함께 넘기고, 못 받으면 표시 없이 연다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차"), update(14, "회의록")]);
    vi.mocked(listUnreadChanges).mockResolvedValueOnce(["b2", "b1"]);
    renderBell();

    fireEvent.click(await screen.findByLabelText("수정 알림"));
    fireEvent.click(await screen.findByText(/배포 절차/));
    expect(await screen.findByText("페이지 화면 b2,b1")).toBeTruthy();
    expect(listUnreadChanges).toHaveBeenCalledWith(11);
  });

  it("바뀐 블록 조회가 실패해도 페이지는 연다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차")]);
    vi.mocked(listUnreadChanges).mockRejectedValueOnce(new Error("404"));
    renderBell();

    fireEvent.click(await screen.findByLabelText("수정 알림"));
    fireEvent.click(await screen.findByText(/배포 절차/));
    expect(await screen.findByText("페이지 화면")).toBeTruthy();
  });

  it("@언급으로 온 알림에는 나를 언급 표시를 붙인다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차", "PAGE", true), update(14, "회의록")]);
    renderBell();

    fireEvent.click(await screen.findByLabelText("수정 알림"));
    expect(await screen.findByText(/@나를 언급/)).toBeTruthy();
    expect(screen.getAllByText(/@나를 언급/)).toHaveLength(1);
  });

  it("종을 열어 본 뒤 새 알림이 오면 점이 다시 보인다 (본 기록은 다시 그려도 유지)", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차")]);
    const queryClient = renderBell();
    await waitFor(() => expect(dot()).not.toBeNull());
    fireEvent.click(screen.getByLabelText("수정 알림"));
    await waitFor(() => expect(dot()).toBeNull());

    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차"), update(14, "회의록")]);
    await queryClient.refetchQueries();
    await waitFor(() => expect(dot()).not.toBeNull());
  });

  it("이미 본 알림만 있으면 처음 그릴 때도 점이 없다", async () => {
    const doc = update(11, "배포 절차");
    localStorage.setItem("notification-seen-1", JSON.stringify([`doc:11:${doc.updatedAt}`]));
    vi.mocked(listDocumentUpdates).mockResolvedValue([doc]);
    renderBell();
    await waitFor(() => expect(listDocumentUpdates).toHaveBeenCalled());
    await screen.findByLabelText("수정 알림");
    expect(dot()).toBeNull();
  });

  it("최근 수정된 게시글이 없으면 점 없이 안내 문구를 보여준다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([]);
    renderBell();
    fireEvent.click(screen.getByLabelText("수정 알림"));
    expect(await screen.findByText("최근 수정된 게시글이 없습니다.")).toBeTruthy();
    expect(dot()).toBeNull();
  });

  it("관리자는 가입 요청 건수를 함께 보고 팀원 화면으로 이동한다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "관리자", active: true, admin: true }, me: null });
    vi.mocked(countPendingSignups).mockResolvedValue(2);
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차")]);
    renderBell();
    await waitFor(() => expect(dot()).not.toBeNull());
    fireEvent.click(screen.getByLabelText("수정 알림"));
    fireEvent.click(await screen.findByText("가입 요청 2건"));
    expect(await screen.findByText("팀원 화면")).toBeTruthy();
  });

  it("처음 열 때는 종을 흔들지 않고, 이후 새 알림이 늘어나면 한 번 흔든다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차")]);
    const queryClient = renderBell();
    await waitFor(() => expect(dot()).not.toBeNull());
    const bell = () => screen.getByLabelText("수정 알림").querySelector("svg")!;
    expect(bell().hasAttribute("data-ring")).toBe(false);

    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차"), update(14, "회의록")]);
    await queryClient.refetchQueries();
    await waitFor(() => expect(bell().hasAttribute("data-ring")).toBe(true));
  });

  it("팀장 이상·개발자는 최근 수정된 게시글 위에 근무 상황 변경을 보고, 누르면 확인 처리 후 그 달 근무 상황표로 이동한다", async () => {
    vi.mocked(listWorkStatusNotices).mockResolvedValue({ enabled: true, items: [notice(5, "홍길동 연차"), notice(6, "이순신 출장", "DELETED")] });
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차")]);
    renderBell();

    await waitFor(() => expect(dot()).not.toBeNull());
    fireEvent.click(screen.getByLabelText("수정 알림"));
    const sectionTitle = await screen.findByText("근무 상황 변경");
    // 근무 상황 변경 칸이 최근 수정된 게시글보다 위
    expect(sectionTitle.compareDocumentPosition(screen.getByText("최근 수정된 게시글")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("삭제")).toBeTruthy();
    expect(screen.getAllByText("12/3(목) ~ 12/4(금) · 김동료 · 2분 전")).toHaveLength(2);

    fireEvent.click(screen.getByText("홍길동 연차"));
    expect(await screen.findByText("근무 상황표 ?month=2026-12")).toBeTruthy();
    await waitFor(() => expect(markWorkStatusNoticeRead).toHaveBeenCalledWith(5, expect.anything()));
  });

  it("칸마다 모두 삭제로 그 칸 알림을 모두 확인 처리하고, 알림이 없으면 버튼을 두지 않는다", async () => {
    vi.mocked(listWorkStatusNotices).mockResolvedValue({ enabled: true, items: [notice(5, "홍길동 연차")] });
    vi.mocked(listDocumentUpdates).mockResolvedValue([update(11, "배포 절차")]);
    renderBell();
    fireEvent.click(await screen.findByLabelText("수정 알림"));
    await screen.findByText("홍길동 연차");
    const [workClear, docClear] = screen.getAllByRole("button", { name: "모두 삭제", hidden: true });

    vi.mocked(listWorkStatusNotices).mockResolvedValue({ enabled: true, items: [] });
    fireEvent.click(workClear);
    await waitFor(() => expect(markAllWorkStatusNoticesRead).toHaveBeenCalled());
    expect(await screen.findByText("새로운 근무 상황 변경이 없습니다.")).toBeTruthy();
    expect(markAllDocumentUpdatesRead).not.toHaveBeenCalled();

    vi.mocked(listDocumentUpdates).mockResolvedValue([]);
    fireEvent.click(docClear);
    await waitFor(() => expect(markAllDocumentUpdatesRead).toHaveBeenCalled());
    expect(await screen.findByText("최근 수정된 게시글이 없습니다.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "모두 삭제", hidden: true })).toBeNull();
  });

  it("알림 대상이 아니면 근무 상황 변경 칸을 보이지 않는다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([]);
    renderBell();
    fireEvent.click(screen.getByLabelText("수정 알림"));
    expect(await screen.findByText("최근 수정된 게시글")).toBeTruthy();
    expect(screen.queryByText("근무 상황 변경")).toBeNull();
  });

  it("주간업무 작성 요청은 맨 위 칸에 보이고, 누르면 확인 처리하고 그 주 내 보고 작성 화면으로 간다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([]);
    vi.mocked(listWeeklyReportReminders).mockResolvedValue([
      { id: 7, weekStart: "2026-11-30", senderName: "팀장", createdAt: new Date(Date.now() - 3 * 60_000).toISOString() },
    ]);
    renderBell();

    await waitFor(() => expect(dot()).not.toBeNull());
    fireEvent.click(screen.getByLabelText("수정 알림"));
    expect(await screen.findByText("주간업무 작성 요청")).toBeTruthy();
    expect(screen.getByText("11.30 – 12.4 · 팀장 · 3분 전")).toBeTruthy();

    fireEvent.click(screen.getByText("12월 1주차 주간업무를 작성해 주세요"));
    expect(await screen.findByText("내 보고 작성 ?week=2026-11-30")).toBeTruthy();
    expect(vi.mocked(markWeeklyReportReminderRead).mock.calls[0][0]).toBe(7);
  });

  it("받은 작성 요청이 없으면 주간업무 칸을 보이지 않고, 있으면 모두 삭제로 지운다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([]);
    renderBell();
    fireEvent.click(await screen.findByLabelText("수정 알림"));
    expect(await screen.findByText("최근 수정된 게시글")).toBeTruthy();
    expect(screen.queryByText("주간업무 작성 요청")).toBeNull();
    cleanup();

    vi.mocked(listWeeklyReportReminders).mockResolvedValue([
      { id: 7, weekStart: "2026-11-30", senderName: "팀장", createdAt: new Date().toISOString() },
    ]);
    renderBell();
    fireEvent.click(await screen.findByLabelText("수정 알림"));
    expect(await screen.findByText("주간업무 작성 요청")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "모두 삭제", hidden: true }));
    await waitFor(() => expect(markAllWeeklyReportRemindersRead).toHaveBeenCalled());
  });

  it("일반 팀원은 가입 요청 수를 조회하지 않는다", async () => {
    vi.mocked(listDocumentUpdates).mockResolvedValue([]);
    renderBell();
    await waitFor(() => expect(listDocumentUpdates).toHaveBeenCalled());
    expect(countPendingSignups).not.toHaveBeenCalled();
  });
});

describe("updateFormat", () => {
  it("최상위 페이지 본문은 /spaces, 파일은 /files, 나머지는 /documents로 연결한다", () => {
    const spaces: SpaceDto[] = [
      { id: 1, name: "스쿨북스", description: null, documentCount: 1, homeDocumentId: 10, kind: "PROJECT", section: "INTERNAL", icon: null, cover: null },
      { id: 2, name: "메모", description: null, documentCount: 1, homeDocumentId: 20, kind: "PAGE", section: "INTERNAL", icon: null, cover: null },
    ];
    expect(updatePath(update(10, "스쿨북스"), spaces)).toBe("/spaces/1");
    expect(updatePath(update(15, "양식.xlsx", "FILE"), spaces)).toBe("/files/15");
    expect(updatePath(update(11, "배포 절차"), spaces)).toBe("/documents/11");
    // 최상위 페이지 본문도 /spaces로 열지만 폴더 아이콘은 프로젝트 본문만
    expect(updatePath({ ...update(20, "메모"), spaceId: 2 }, spaces)).toBe("/spaces/2");
    expect(isProjectHome(update(10, "스쿨북스"), spaces)).toBe(true);
    expect(isProjectHome(update(20, "메모"), spaces)).toBe(false);
  });

  it("수정 시각을 방금 전·분·시간·일 단위로 짧게 표시한다", () => {
    const now = Date.parse("2026-11-05T10:00:00Z");
    expect(formatRelative("2026-11-05T09:59:30Z", now)).toBe("방금 전");
    expect(formatRelative("2026-11-05T09:15:00Z", now)).toBe("45분 전");
    expect(formatRelative("2026-11-05T07:00:00Z", now)).toBe("3시간 전");
    expect(formatRelative("2026-11-03T10:00:00Z", now)).toBe("2일 전");
  });
});
