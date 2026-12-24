import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { endSession, extendSession, getMe, getSession } from "../api/auth";
import { ApiError } from "../api/client";
import { updateMember } from "../api/members";
import { AuthGate, CONNECTION_RETRY_MS, LoginPage, PENDING_RECHECK_MS, connectionErrorCode, pendingRecheckInterval } from "./AuthGate";

vi.mock("../api/auth", () => ({ getMe: vi.fn(), logout: vi.fn(), endSession: vi.fn(), extendSession: vi.fn(), getSession: vi.fn() }));
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "운영팀", "기획팀"]), listSubTeams: vi.fn(async () => ({})) }));
vi.mock("../api/members", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api/members")>()), updateMember: vi.fn() }));

const HOUR = 60 * 60_000;

describe("AuthGate", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.mocked(getSession).mockResolvedValue({ remainingMs: 4 * HOUR, extendable: true });
    vi.mocked(endSession).mockResolvedValue(undefined);
  });
  afterEach(() => { cleanup(); window.history.replaceState({}, "", "/"); });

  function renderGate() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MantineProvider><QueryClientProvider client={client}><AuthGate><div>포털 본문</div></AuthGate></QueryClientProvider></MantineProvider>);
  }

  it("로그인하지 않으면 구글 로그인 링크를 보여준다", async () => {
    vi.mocked(getMe).mockRejectedValue(new ApiError("UNAUTHENTICATED", "로그인 필요", 401));
    renderGate();
    expect((await screen.findByText("Google로 로그인")).closest("a")?.getAttribute("href")).toBe("/oauth2/authorization/google");
  });

  // 1초 간격 타이머를 모두 돌리지 않고 시각만 앞당김
  async function skip(ms: number) {
    vi.setSystemTime(Date.now() + ms);
    await vi.advanceTimersByTimeAsync(1_000);
  }

  async function withPortal(run: () => Promise<void>) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(getMe).mockResolvedValue({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "홍길동", admin: false });
      renderGate();
      expect(await screen.findByText("포털 본문")).toBeTruthy();
      await run();
    } finally {
      vi.useRealTimers();
    }
  }

  it("조작이 있어도 4시간이 지나면 세션을 끊고 로그인 화면으로 바꾼다", () => withPortal(async () => {
    await skip(3 * HOUR);
    fireEvent.keyDown(window, { key: "a" });
    vi.mocked(getMe).mockRejectedValue(new ApiError("UNAUTHENTICATED", "로그인 필요", 401));
    await skip(HOUR);
    expect(await screen.findByText(/로그인 유지 시간이 만료되어 로그아웃되었습니다/)).toBeTruthy();
    expect(screen.queryByText("포털 본문")).toBeNull();
    expect(endSession).toHaveBeenCalledTimes(1);
    // 로그인 화면도 포털과 같은 글래스 재질 범위
    expect(document.documentElement.hasAttribute("data-glass")).toBe(true);
  }));

  it("만료 10분 전에 안내 창을 띄우고 연장하면 닫는다", () => withPortal(async () => {
    vi.mocked(extendSession).mockResolvedValue({ remainingMs: 4 * HOUR, extendable: true });
    await skip(4 * HOUR - 11 * 60_000);
    expect(screen.queryByText("자동 로그아웃 안내")).toBeNull();
    await skip(60_000);
    fireEvent.click(await screen.findByRole("button", { name: "연장하기" }));
    await vi.advanceTimersByTimeAsync(2_000);
    await waitFor(() => expect(screen.queryByText("자동 로그아웃 안내")).toBeNull());
    await skip(HOUR);
    expect(screen.getByText("포털 본문")).toBeTruthy();
    expect(endSession).not.toHaveBeenCalled();
  }));

  it("최대 로그인 기간에 닿으면 연장 버튼을 보여주지 않는다", () => {
    vi.mocked(getSession).mockResolvedValue({ remainingMs: 5 * 60_000, extendable: false });
    return withPortal(async () => {
      await skip(0);
      expect(await screen.findByText(/연장할 수 없습니다/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "연장하기" })).toBeNull();
    });
  });

  it("도메인 오류는 회사 계정 안내를 보여준다", () => {
    window.history.replaceState({}, "", "/login?error=domain");
    render(<MantineProvider><LoginPage /></MantineProvider>);
    expect(screen.getByText("회사 계정(@example.com, @example.org)으로 로그인해 주세요")).toBeTruthy();
  });

  it.each([["PENDING", "승인을 기다리는 중입니다"], ["REJECTED", "가입이 거절되었습니다. 관리자에게 문의하세요"]] as const)(
    "%s 상태와 이메일을 보여준다", async (status, message) => {
      vi.mocked(getMe).mockResolvedValue({ email: "a@example.com", status, memberId: null, memberName: null, admin: false });
      renderGate();
      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.getByText("a@example.com")).toBeTruthy();
    },
  );

  it("승인 대기 중에만 주기적으로 다시 확인한다", () => {
    const me = (status: "PENDING" | "APPROVED" | "REJECTED") => ({ email: "a@example.com", status, memberId: null, memberName: null, admin: false });
    expect(pendingRecheckInterval(me("PENDING"))).toBe(PENDING_RECHECK_MS);
    expect(pendingRecheckInterval(me("APPROVED"))).toBe(false);
    expect(pendingRecheckInterval(me("REJECTED"))).toBe(false);
    expect(pendingRecheckInterval(undefined)).toBe(false);
  });

  it("승인 대기 화면은 관리자가 승인하면 새로고침 없이 본문으로 바뀐다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(getMe)
        .mockResolvedValueOnce({ email: "a@example.com", status: "PENDING", memberId: null, memberName: null, admin: false })
        .mockResolvedValue({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false });
      renderGate();
      expect(await screen.findByText("승인을 기다리는 중입니다")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(PENDING_RECHECK_MS);
      expect(await screen.findByText("포털 본문")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("승인된 사용자는 본문을 보고 비활성화되면 접근 차단 화면을 본다", async () => {
    vi.mocked(getMe)
      .mockResolvedValueOnce({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false, active: true })
      .mockResolvedValue({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false, active: false });
    renderGate();
    expect(await screen.findByText("포털 본문")).toBeTruthy();
    window.dispatchEvent(new CustomEvent("portal:auth-changed", { detail: "MEMBER_INACTIVE" }));
    expect(await screen.findByText("접근 권한이 없습니다")).toBeTruthy();
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
  });

  it("쓰는 중에 삭제되면 승인 대기로 바뀌고, 다시 승인되면 새로고침 없이 본문으로 돌아온다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(getMe)
        .mockResolvedValueOnce({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false, active: true })
        .mockResolvedValueOnce({ email: "a@example.com", status: "PENDING", memberId: 1, memberName: "팀원", admin: false, active: false })
        .mockResolvedValue({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false, active: true });
      renderGate();
      expect(await screen.findByText("포털 본문")).toBeTruthy();
      window.dispatchEvent(new CustomEvent("portal:auth-changed", { detail: "MEMBER_INACTIVE" }));
      expect(await screen.findByText("승인을 기다리는 중입니다")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(PENDING_RECHECK_MS);
      expect(await screen.findByText("포털 본문")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("승인 후 부서·직책을 입력하지 않았으면 내 정보 입력 화면을 거쳐 본문으로 들어간다", async () => {
    vi.mocked(getMe)
      .mockResolvedValueOnce({ email: "a@example.com", status: "APPROVED", memberId: 4, memberName: "홍길동", admin: false, active: true, profileComplete: false })
      .mockResolvedValue({ email: "a@example.com", status: "APPROVED", memberId: 4, memberName: "홍길동", admin: false, active: true, profileComplete: true });
    vi.mocked(updateMember).mockResolvedValue({ id: 4, name: "홍길동", active: true });
    renderGate();
    expect(await screen.findByText("내 정보 입력")).toBeTruthy();
    expect(screen.queryByText("포털 본문")).toBeNull();
    const start = screen.getByRole("button", { name: "시작하기" });
    expect(start.hasAttribute("disabled")).toBe(true);
    // 사업부는 자동, 부서는 서버 목록을 받은 뒤 고름
    await waitFor(() => expect(Array.from(document.querySelectorAll("[data-combobox-option]")).some((o) => o.textContent === "운영팀")).toBe(true));
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "운영팀")!);
    const option = Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "선임");
    fireEvent.click(option!);
    // 처음 가입한 사람도 숫자만 넣으면 하이픈이 붙고 내선번호는 3자리까지
    fireEvent.change(screen.getByLabelText(/^전화번호/), { target: { value: "01000000000" } });
    fireEvent.change(screen.getByLabelText(/^내선번호/), { target: { value: "3861" } });
    fireEvent.click(start);
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(4, { department: "문화콘텐츠사업부", team: "운영팀", subTeam: "", jobRank: "SENIOR", phone: "010-0000-0000", extension: "386" }));
    expect(await screen.findByText("포털 본문")).toBeTruthy();
  });

  it("서버에 연결하지 못하면 안내하고, 서버가 돌아오면 자동으로 본문을 보여준다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(getMe)
        .mockRejectedValueOnce(new ApiError("UNKNOWN_ERROR", "요청을 처리하지 못했습니다 (502)", 502))
        .mockResolvedValue({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false, active: true });
      renderGate();
      expect(await screen.findByText("서버를 준비하는 중입니다")).toBeTruthy();
      expect(screen.getByText("502")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(CONNECTION_RETRY_MS);
      expect(await screen.findByText("포털 본문")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("연결 실패는 Network Error, 서버 오류는 상태 코드로 보여준다", () => {
    expect(connectionErrorCode(new TypeError("Failed to fetch"))).toBe("Network Error");
    expect(connectionErrorCode(new ApiError("INTERNAL_ERROR", "", 500))).toBe("500");
  });

  it("이미 본문을 보던 중 로그인 정보 확인이 잠깐 실패해도 본문을 그대로 둔다", async () => {
    vi.mocked(getMe)
      .mockResolvedValueOnce({ email: "a@example.com", status: "APPROVED", memberId: 1, memberName: "팀원", admin: false, active: true })
      .mockRejectedValue(new TypeError("Failed to fetch"));
    renderGate();
    expect(await screen.findByText("포털 본문")).toBeTruthy();
    window.dispatchEvent(new CustomEvent("portal:auth-changed"));
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
    expect(screen.getByText("포털 본문")).toBeTruthy();
    expect(screen.queryByText("서버에 연결하지 못했습니다")).toBeNull();
  });
});
