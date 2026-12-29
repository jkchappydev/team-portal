import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { searchAccessLogs } from "../api/accessLogs";
import type { AccessLogDto } from "../api/accessLogs";
import { useCurrentUser } from "../user/currentUser";
import { AccessLogsPage } from "./AccessLogsPage";
import { browserLabel, detailLabel, eventLabel, isWarning } from "./accessLogFormat";

vi.mock("../api/accessLogs", async (original) => ({
  ...(await original<typeof import("../api/accessLogs")>()),
  searchAccessLogs: vi.fn(),
}));
vi.mock("../api/members", async (original) => ({ ...(await original<typeof import("../api/members")>()), listMembers: vi.fn(async () => [
  { id: 12, name: "가상 팀원", active: true }]) }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const log = (id: number, patch: Partial<AccessLogDto>): AccessLogDto => ({
  id, event: "LOGIN_SUCCESS", memberId: 12, memberName: "가상 팀원", email: "member@example.com", target: null, targetLabel: null,
  detail: null, ip: "203.0.113.25", forwardedFor: "203.0.113.25, 172.18.0.1", userAgent: CHROME,
  createdAt: "2026-12-11T00:02:14Z", ...patch,
});

describe("AccessLogsPage", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "개발자", active: true, admin: true, developer: true }, me: null } as ReturnType<typeof useCurrentUser>);
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  const renderPage = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MantineProvider><QueryClientProvider client={client}><AccessLogsPage /></QueryClientProvider></MantineProvider>);
  };

  it("최근 7일 기록을 최신순으로 보여 주고, 차단·거부된 조회는 주의 표시를 붙인다", async () => {
    vi.mocked(searchAccessLogs).mockResolvedValue({ page: 0, totalPages: 1, totalCount: 3, items: [
      log(3, { event: "LOGIN_DENIED", memberId: null, memberName: null, email: "outsider@example.org", detail: "회사 계정 아님", ip: "198.51.100.77" }),
      log(2, { event: "LINK_ACCOUNT_VIEW", email: null, target: "link:17", detail: "거부: NOT_FOUND" }),
      log(1, { event: "LINK_ACCOUNT_VIEW", email: null, target: "link:3", targetLabel: "젠킨스" }),
    ] });
    renderPage();

    const denied = (await screen.findByText("outsider@example.org")).closest("tr")!;
    expect(within(denied).getByText("로그인 차단")).toBeTruthy();
    expect(within(denied).getByText("198.51.100.77")).toBeTruthy();
    expect(screen.getByText("계정 정보 조회 거부")).toBeTruthy();
    expect(screen.getByText("링크 17")).toBeTruthy();
    expect(screen.getByText("다른 팀 링크이거나 없는 링크").getAttribute("title")).toBe("거부: NOT_FOUND");
    expect(screen.getByText("젠킨스")).toBeTruthy();
    expect(screen.getByText("총 3건")).toBeTruthy();
    expect(searchAccessLogs).toHaveBeenCalledWith({ days: 7, event: null, warningOnly: false, memberId: null, keyword: "", page: 0 });
  });

  it("종류에서 주의 기록을 고르면 주의 기록만 첫 쪽부터 다시 조회한다", async () => {
    vi.mocked(searchAccessLogs).mockResolvedValue({ page: 0, totalPages: 1, totalCount: 0, items: [] });
    renderPage();
    expect(await screen.findByText("조건에 맞는 접근 기록이 없습니다.")).toBeTruthy();

    fireEvent.click(screen.getAllByLabelText("종류").find((el) => el.tagName === "INPUT")!);
    fireEvent.click(await screen.findByRole("option", { name: "주의 기록", hidden: true }));

    await waitFor(() => expect(searchAccessLogs).toHaveBeenLastCalledWith(
      { days: 7, event: null, warningOnly: true, memberId: null, keyword: "", page: 0 }));
  });

  it("관리자여도 개발자가 아니면 조회하지 않고 안내만 보여 준다", () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 2, name: "관리자", active: true, admin: true, developer: false }, me: null } as ReturnType<typeof useCurrentUser>);
    renderPage();

    expect(screen.getByText("개발자만 조회할 수 있습니다.")).toBeTruthy();
    expect(searchAccessLogs).not.toHaveBeenCalled();
  });

  it("브라우저 정보는 브라우저·운영체제로 줄인다", () => {
    expect(browserLabel(CHROME)).toBe("Chrome · Windows");
    expect(browserLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari · iOS");
    expect(browserLabel("curl/8.4.0")).toBe("curl/8.4.0");
    expect(browserLabel(null)).toBe("-");
  });

  it("상세의 오류 코드는 설명으로 바꾸고, 모르는 코드는 그대로 둔다", () => {
    expect(detailLabel(log(1, { event: "LOGIN_FAILURE", detail: "invalid_state_parameter" }))).toBe("로그인 요청 확인 실패(만료되었거나 위조된 요청)");
    expect(detailLabel(log(1, { event: "LOGIN_FAILURE", detail: "unknown_code" }))).toBe("unknown_code");
    expect(detailLabel(log(1, { event: "LINK_ACCOUNT_VIEW", detail: "거부: NOT_FOUND" }))).toBe("다른 팀 링크이거나 없는 링크");
    expect(detailLabel(log(1, { event: "LOGIN_DENIED", detail: "회사 계정 아님" }))).toBe("회사 계정 아님");
    expect(detailLabel(log(1, {}))).toBe("");
  });

  it("세션 차단과 개인 계정 예외 로그인은 주의 기록으로 표시한다", () => {
    expect(eventLabel(log(1, { event: "SESSION_REJECTED", detail: "브라우저 정보 불일치" }))).toBe("세션 차단");
    expect(isWarning(log(1, { event: "SESSION_REJECTED" }))).toBe(true);
    expect(isWarning(log(1, { event: "LOGIN_SUCCESS", detail: "개인 계정 예외 허용" }))).toBe(true);
    expect(isWarning(log(1, { event: "LOGIN_SUCCESS" }))).toBe(false);
  });
});
