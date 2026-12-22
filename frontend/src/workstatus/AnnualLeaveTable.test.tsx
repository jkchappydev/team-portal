import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnnualLeaveTable } from "./AnnualLeaveTable";
import { listAnnualLeaves, updateAnnualLeave } from "../api/annualLeaves";
import { moveMember } from "../api/members";
import { useCurrentUser } from "../user/currentUser";
import { copyText } from "../documents/clipboard";
import { showToast } from "../toast/toastStore";

vi.mock("../api/annualLeaves", () => ({
  listAnnualLeaves: vi.fn(() => Promise.resolve([{
    memberId: 1,
    memberName: "홍길동",
    confirmedDays: 15,
    carriedDays: 1,
    totalDays: 16,
    usedDays: 2.75,
    remainingDays: 13.25,
    weeklyUsages: [{ month: 11, week: 2, days: 1.75, dates: [
      { date: "2026-11-09", label: "연차" },
      { date: "2026-11-10", label: "오후 반차" },
      { date: "2026-11-11", label: "오전 반반차" },
    ] },{ month: 3, week: 1, days: 1 }, { month: 5, week: 3, days: 0.25 },
    { month: 9, week: 2, days: 0, dates: [{ date: "2026-09-07", label: "공가" }] }],
    editable: true,
  }])),
  updateAnnualLeave: vi.fn(() => Promise.resolve({})),
}));
vi.mock("../documents/clipboard", () => ({ copyText: vi.fn(() => Promise.resolve()) }));
vi.mock("../toast/toastStore", () => ({ showToast: vi.fn() }));
vi.mock("../api/members", () => ({ moveMember: vi.fn(() => Promise.resolve()) }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn(() => ({ user: null, me: null })) }));

describe("AnnualLeaveTable", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => { cleanup(); vi.mocked(useCurrentUser).mockReturnValue({ user: null, me: null }); });

  function renderTable() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MantineProvider>
        <QueryClientProvider client={queryClient}>
          <AnnualLeaveTable year={2026} />
        </QueryClientProvider>
      </MantineProvider>,
    );
  }

  it("연차 사용량과 남은 연차를 표시한다", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MantineProvider>
        <QueryClientProvider client={queryClient}>
          <AnnualLeaveTable year={2026} />
        </QueryClientProvider>
      </MantineProvider>,
    );

    expect(await screen.findByText("홍길동")).toBeTruthy();
    expect(screen.getByText("2.75")).toBeTruthy();
    // 월·주 칸에 사용 일수 표시
    expect(screen.getByTestId("usage-1-11-2").textContent).toBe("1.75");
    expect(screen.getByTestId("usage-1-3-1").textContent).toBe("1");
    expect(screen.getByTestId("usage-1-3-2").textContent).toBe("");
    expect(screen.getByText("12월")).toBeTruthy();
    expect(screen.getByText("13.25")).toBeTruthy();
    // 공가만 쓴 주는 0으로 표시 (팀자율 열은 없음)
    expect(screen.getByTestId("usage-1-9-2").textContent).toBe("0");
    expect(screen.queryByText("팀자율")).toBeNull();
  });

  it("올해 표는 이번 주 열만 표시한다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 13, 10));
    try {
      renderTable();
      expect(await screen.findByText("홍길동")).toBeTruthy();
      const current = document.querySelectorAll("[data-current-week]");
      expect(current.length).toBe(1);
      expect(current[0].getAttribute("data-testid")).toBe("week-head-11-2");
    } finally {
      vi.useRealTimers();
    }
  });

  it("주 번호에 마우스를 올리면 해당 주의 월~금 날짜 범위를 보여준다", async () => {
    renderTable();
    expect(await screen.findByText("홍길동")).toBeTruthy();
    fireEvent.mouseEnter(screen.getByTestId("week-head-11-1"));
    expect(await screen.findByText("11/2(월) ~ 11/6(금)")).toBeTruthy();
  });

  it("사용 일수 칸에 마우스를 올리면 그 주에 연차를 쓴 날짜를 메모로 보여준다", async () => {
    renderTable();
    expect(await screen.findByText("홍길동")).toBeTruthy();
    fireEvent.mouseEnter(screen.getByTestId("usage-1-11-2"));
    expect(await screen.findByText("11/9 (월) 연차")).toBeTruthy();
    expect(screen.getByText("11/10 (화) 오후 반차")).toBeTruthy();
    expect(screen.getByText("11/11 (수) 오전 반반차")).toBeTruthy();
  });

  it("사용 일수 칸을 누르면 그 주 날짜를 한 번에 복사하고 알림을 띄운다", async () => {
    renderTable();
    expect(await screen.findByText("홍길동")).toBeTruthy();
    fireEvent.click(screen.getByTestId("usage-1-11-2"));
    await waitFor(() => expect(copyText).toHaveBeenCalledWith("11/9 (1)\n11/10 (0.5)\n11/11 (0.25)"));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("11/9 (1), 11/10 (0.5), 11/11 (0.25) 복사했습니다"));
    // 날짜 정보가 없는 칸은 복사하지 않음
    vi.mocked(copyText).mockClear();
    fireEvent.click(screen.getByTestId("usage-1-3-1"));
    expect(copyText).not.toHaveBeenCalled();
  });

  it("1 미만 사용 일수도 0.25처럼 앞자리 0을 붙여 표시한다", async () => {
    renderTable();
    expect(await screen.findByText("홍길동")).toBeTruthy();
    // 1 미만 값도 앞자리 0을 생략하지 않음
    expect(screen.getByTestId("usage-1-5-3").textContent).toBe("0.25");
  });

  it("확정 연차를 바꾸고 포커스를 옮기면 바로 저장한다", async () => {
    renderTable();
    const input = await screen.findByLabelText("홍길동 확정 연차");
    fireEvent.change(input, { target: { value: "16" } });
    fireEvent.blur(input);
    await waitFor(() => expect(updateAnnualLeave).toHaveBeenCalledWith(1, 2026, { confirmedDays: 16, carriedDays: 1 }));
  });

  it("관리자가 아니어도 손잡이로 순서를 바꾸고 서버에 저장한다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "첫째", active: true, admin: false }, me: null });
    vi.mocked(listAnnualLeaves).mockResolvedValueOnce([
      { memberId: 1, memberName: "첫째", confirmedDays: 0, carriedDays: 0, totalDays: 0, usedDays: 0, remainingDays: 0, weeklyUsages: [], editable: true },
      { memberId: 2, memberName: "둘째", confirmedDays: 0, carriedDays: 0, totalDays: 0, usedDays: 0, remainingDays: 0, weeklyUsages: [], editable: true },
    ]);
    renderTable();
    const handle = await screen.findByLabelText("둘째 순서 변경");
    const target = screen.getByText("첫째").closest("tr")!;
    const transfer = { clearData: vi.fn(), setData: vi.fn(), effectAllowed: "move" };
    fireEvent.dragStart(handle, { dataTransfer: transfer });
    fireEvent.dragOver(target, { clientY: -1, dataTransfer: transfer });
    expect(target.getAttribute("data-member-drop")).toBe("before");
    fireEvent.drop(target, { clientY: -1, dataTransfer: transfer });
    await waitFor(() => expect(moveMember).toHaveBeenCalledWith(2, 1));
  });

  it("퇴사(삭제)한 팀원 줄은 연차 값만 보여주고 고칠 수 없다", async () => {
    vi.mocked(listAnnualLeaves).mockResolvedValueOnce([
      { memberId: 3, memberName: "퇴사자", confirmedDays: 15, carriedDays: 0, totalDays: 15, usedDays: 1, remainingDays: 14,
        weeklyUsages: [{ month: 3, week: 1, days: 1 }], editable: false },
    ]);
    renderTable();
    expect(await screen.findByText("퇴사자")).toBeTruthy();
    expect(screen.getByLabelText("퇴사자 확정 연차").tagName).not.toBe("INPUT");
    expect(screen.getByLabelText("퇴사자 확정 연차").textContent).toBe("15");
  });

  it("좁은 화면은 이름·사용·이월·확정·잔여 요약 표로 보이고, 이름을 누르면 월별 사용 날짜를 펼친다", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      renderTable();
      const toggle = await screen.findByRole("button", { name: "홍길동 연차 자세히" });
      // 주 단위 칸 없이 요약 표만
      expect(screen.getByRole("table", { name: "2026년 연차 요약" })).toBeTruthy();
      expect(screen.queryByTestId("week-head-1-1")).toBeNull();
      expect(screen.getByText("2.75")).toBeTruthy();
      expect(screen.getByText("13.25")).toBeTruthy();
      // 이월·확정은 칸에서 바로 수정
      expect(screen.getByLabelText("홍길동 확정 연차")).toBeTruthy();
      expect(screen.queryByText("11/10 (화) 오후 반차")).toBeNull();
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(screen.getByText("11/10 (화) 오후 반차")).toBeTruthy();
      expect(screen.getByText("1.75일")).toBeTruthy();
    } finally {
      window.matchMedia = original;
    }
  });
});
