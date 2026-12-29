import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAnnualLeave } from "../api/annualLeaves";
import { createWorkStatus } from "../api/workStatuses";
import type { WorkStatusDto } from "../api/workStatuses";
import { WorkStatusForm } from "./WorkStatusForm";

vi.mock("../api/members", () => ({
  listMembers: () => Promise.resolve([{ id: 1, name: "홍길동", active: true }, { id: 2, name: "이순신", active: true }]),
}));

vi.mock("../api/workStatuses", () => ({
  createWorkStatus: vi.fn(),
  deleteWorkStatus: vi.fn(),
  listWorkStatuses: () => Promise.resolve([]),
  updateWorkStatus: vi.fn(),
}));

vi.mock("../api/annualLeaves", () => ({ getAnnualLeave: vi.fn() }));

function renderForm(canManageOthers = true, editing: WorkStatusDto | null = null) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MantineProvider>
      <QueryClientProvider client={queryClient}>
        <WorkStatusForm
          opened
          onClose={() => {}}
          editing={editing}
          defaultDate="2026-11-04"
          currentUserId={1}
          canManageOthers={canManageOthers}
        />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("WorkStatusForm", () => {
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
    // Mantine 선택 목록이 고른 항목으로 스크롤할 때 쓰는 함수 (jsdom에 없음)
    Element.prototype.scrollIntoView ??= () => {};
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  beforeEach(() => {
    // 오늘 2026-12-15: 11/4는 지난 날짜, 12/16 이후는 앞으로 쓸 날짜
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 15, 9) });
    const leaves = [
      { memberId: 1, memberName: "홍길동", confirmedDays: 15, carriedDays: 0, totalDays: 15, usedDays: 7.5, remainingDays: 7.5, editable: true,
        weeklyUsages: [
          { month: 11, week: 1, days: 1, dates: [{ date: "2026-11-05", label: "연차", days: 1 }] },
          { month: 12, week: 3, days: 0.5, dates: [{ date: "2026-12-17", label: "오전 반차", days: 0.5 }] },
        ] },
      { memberId: 2, memberName: "이순신", confirmedDays: 15, carriedDays: 1, totalDays: 16, usedDays: 4, remainingDays: 12, weeklyUsages: [], editable: true },
    ];
    vi.mocked(getAnnualLeave).mockImplementation((id) => Promise.resolve(leaves.find((leave) => leave.memberId === id)!));
  });

  it("반반차는 시간 대신 오전과 오후를 선택한다", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "반반차" }));

    expect(screen.getByText("오전/오후")).toBeTruthy();
    expect(screen.queryByText("시작 시간")).toBeNull();
    expect(screen.queryByText("종료 시간")).toBeNull();
  });

  it("신규 등록은 종류를 선택해야 하고 선택에 따라 예상 사용량이 바뀐다", async () => {
    renderForm();
    const gauge = await screen.findByRole("meter", { name: "연차 사용량" });
    const register = screen.getByRole<HTMLButtonElement>("button", { name: "등록" });
    expect(register.disabled).toBe(true);
    expect(screen.queryByRole("button", { pressed: true })).toBeNull();
    expect(gauge.getAttribute("aria-valuenow")).toBe("7.5");

    for (const [label, amount] of [["연차", "8.5"], ["반차", "8"], ["반반차", "7.75"], ["기타", "7.5"]]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(gauge.getAttribute("aria-valuenow")).toBe(amount);
      expect(register.disabled).toBe(false);
    }
    expect(screen.queryByText(/^차감 예정/)).toBeNull();
  });

  const leaveItem = (date: string): WorkStatusDto => ({
    id: 9, memberId: 1, memberName: "홍길동", type: "LEAVE", label: "홍길동 연차",
    startDate: date, endDate: date,
    halfDayPeriod: null, startTime: null, endTime: null, place: null, content: null,
  });

  it("지난 연차를 바꾸지 않고 열면 사용으로만 보이고 차감·반환 예정이 없다", async () => {
    renderForm(true, leaveItem("2026-11-04"));

    const gauge = await screen.findByRole("meter", { name: "연차 사용량" });
    expect(screen.getByRole("button", { name: "연차", pressed: true })).toBeTruthy();
    expect(gauge.getAttribute("aria-valuenow")).toBe("7.5");
    expect(gauge.getAttribute("aria-valuetext")).toBe("총 15일 중 7.5일 사용");
    expect(screen.getByText("총 15일 중 7.5일 사용")).toBeTruthy();
    expect(screen.queryByText(/차감 예정|반환 예정/)).toBeNull();
    expect(gauge.querySelector("[data-preview]")).toBeNull();
  });

  it("수정으로 줄어든 일수만 반환 예정으로 표시한다", async () => {
    renderForm(true, leaveItem("2026-11-04"));

    const gauge = await screen.findByRole("meter", { name: "연차 사용량" });
    fireEvent.click(screen.getByRole("button", { name: "반차" }));
    expect(gauge.getAttribute("aria-valuenow")).toBe("7");
    expect(screen.getByText("반환 예정 0.5일")).toBeTruthy();
    expect(screen.getByText("총 15일 중 7일 사용")).toBeTruthy();
    expect(screen.queryByText(/차감 예정/)).toBeNull();
    expect(gauge.querySelector('[data-preview="return"]')).toBeTruthy();
    expect(screen.getByText("8일")).toBeTruthy();
  });

  it("앞으로 쓸 연차를 늘리면 늘어난 일수만 추가 차감 예정으로 표시한다", async () => {
    renderForm(true, { ...leaveItem("2026-12-17"), type: "HALF_DAY", halfDayPeriod: "AM" });

    const gauge = await screen.findByRole("meter", { name: "연차 사용량" });
    expect(screen.queryByText(/차감 예정|반환 예정/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "연차" }));
    expect(screen.getByText("추가 차감 예정 0.5일")).toBeTruthy();
    expect(gauge.getAttribute("aria-valuenow")).toBe("8");
    expect(gauge.querySelector('[data-preview="deduct"]')).toBeTruthy();
    expect(gauge.querySelector('[data-preview="return"]')).toBeNull();
  });

  it("공가는 기본이 기간이고, 오전/오후를 고르면 하루짜리로 바뀐다", async () => {
    vi.mocked(createWorkStatus).mockResolvedValue({} as Awaited<ReturnType<typeof createWorkStatus>>);
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "공가" }));
    expect(screen.getByLabelText("종료일")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("구분", { selector: "input" }));
    fireEvent.click(await screen.findByRole("option", { name: "오전" }));
    expect(screen.queryByLabelText("종료일")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "등록" }));
    await waitFor(() => expect(createWorkStatus).toHaveBeenCalled());
    expect(vi.mocked(createWorkStatus).mock.calls[0][0]).toMatchObject({
      type: "OFFICIAL_LEAVE", startDate: "2026-11-04", endDate: "2026-11-04", halfDayPeriod: "AM",
    });
  });

  it("일반 팀원은 대상자가 본인으로 고정되고 바꿀 수 없다", async () => {
    renderForm(false);
    const select = screen.getByLabelText("대상자", { selector: "input" }) as HTMLInputElement;
    await waitFor(() => expect(select.value).toBe("홍길동"));
    expect(select.disabled).toBe(true);
    expect(screen.getByText("다른 팀원의 근무 상황은 관리자만 등록할 수 있습니다.")).toBeTruthy();
  });

  it("관리자·개발자는 대상자를 다른 팀원으로 바꿀 수 있다", async () => {
    renderForm(true);
    const select = screen.getByLabelText("대상자", { selector: "input" }) as HTMLInputElement;
    await waitFor(() => expect(select.value).toBe("홍길동"));
    const gauge = await screen.findByRole("meter", { name: "연차 사용량" });
    // 보고 있는 팀의 표가 아니라 대상자를 직접 조회
    expect(getAnnualLeave).toHaveBeenCalledWith(1, 2026);
    expect(gauge.getAttribute("aria-valuetext")).toBe("총 15일 중 7.5일 사용");
    expect(select.disabled).toBe(false);
    fireEvent.click(select);
    fireEvent.click(await screen.findByRole("option", { name: "이순신", hidden: true }));
    await waitFor(() => expect(select.value).toBe("이순신"));
    await waitFor(() => expect(screen.getByRole("meter", { name: "연차 사용량" }).getAttribute("aria-valuetext")).toBe("총 16일 중 4일 사용"));
    expect(screen.getByText("12일")).toBeTruthy();
  });

  it("총 연차가 등록되지 않은 사람은 잔여 연차를 표시하지 않는다", async () => {
    vi.mocked(getAnnualLeave).mockResolvedValue({ memberId: 1, memberName: "홍길동", confirmedDays: 0, carriedDays: 0, totalDays: 0,
      usedDays: 5.25, remainingDays: -5.25, editable: true, weeklyUsages: [] });
    renderForm();

    await waitFor(() => expect(screen.queryByRole("region", { name: "잔여 연차" })).toBeNull());
    expect(screen.queryByText("-5.25일")).toBeNull();
  });

  it("수정 창에만 등록일과 최종 수정일을 보여 준다", async () => {
    renderForm();
    expect(screen.queryByText("등록일")).toBeNull();
    cleanup();

    renderForm(true, { id: 9, memberId: 1, memberName: "홍길동", type: "LEAVE", startDate: "2026-12-21", endDate: "2026-12-21",
      halfDayPeriod: null, startTime: null, endTime: null, place: null, content: null, label: "홍길동 연차",
      createdAt: new Date(2026, 11, 10, 10, 40).toISOString(), updatedAt: new Date(2026, 11, 11, 9, 5).toISOString() });
    expect(screen.getByText("등록일").nextElementSibling?.textContent).toBe("2026-12-10 10:40");
    expect(screen.getByText("최종 수정일").nextElementSibling?.textContent).toBe("2026-12-11 09:05");
  });

  it("연차 정보를 불러오지 못해도 근무 상황을 등록할 수 있다", async () => {
    vi.mocked(getAnnualLeave).mockRejectedValue(new Error("연차 조회 실패"));
    renderForm();

    expect(await screen.findByText("연차 정보를 불러오지 못했습니다.")).toBeTruthy();
    expect(screen.queryByRole("meter")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "연차" }));
    expect((screen.getByRole("button", { name: "등록" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("공가는 맨 아래 내용(사유) 칸을 선택으로 입력해 함께 저장한다", async () => {
    vi.mocked(createWorkStatus).mockResolvedValue({} as Awaited<ReturnType<typeof createWorkStatus>>);
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "공가" }));
    fireEvent.change(screen.getByLabelText("내용"), { target: { value: " 예비군 " } });
    fireEvent.click(screen.getByRole("button", { name: "등록" }));
    await waitFor(() => expect(createWorkStatus).toHaveBeenCalled());
    expect(vi.mocked(createWorkStatus).mock.calls.at(-1)![0]).toMatchObject({ type: "OFFICIAL_LEAVE", content: "예비군" });
  });
});
