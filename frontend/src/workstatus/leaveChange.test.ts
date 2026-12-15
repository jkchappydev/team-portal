import { describe, expect, it } from "vitest";
import type { AnnualLeaveSummaryDto } from "../api/annualLeaves";
import type { WorkStatusDto } from "../api/workStatuses";
import { leaveChange } from "./leaveChange";

type Item = Pick<WorkStatusDto, "type" | "startDate" | "endDate">;
const TODAY = "2026-12-15";

// 저장된 날짜별 차감량으로 연차 표 응답 구성 (총 15일)
function balance(days: Record<string, number>): AnnualLeaveSummaryDto {
  const dates = Object.entries(days).map(([date, amount]) => ({ date, label: "연차", days: amount }));
  const usedDays = dates.reduce((sum, d) => sum + d.days, 0);
  return {
    memberId: 1, memberName: "홍길동", confirmedDays: 15, carriedDays: 0, totalDays: 15,
    usedDays, remainingDays: 15 - usedDays, weeklyUsages: [{ month: 12, week: 3, days: usedDays, dates }], editable: true,
  };
}

function change(saved: Record<string, number>, replaced: Item | null, next: Item | null) {
  return leaveChange({ balance: balance(saved), replaced, next, year: 2026, today: TODAY });
}

const leave = (startDate: string, endDate = startDate): Item => ({ type: "LEAVE", startDate, endDate });
const half = (date: string): Item => ({ type: "HALF_DAY", startDate: date, endDate: date });

describe("leaveChange", () => {
  it("지난 연차를 바꾸지 않고 열면 차감·반환 예정이 없다", () => {
    expect(change({ "2026-12-14": 1 }, leave("2026-12-14"), leave("2026-12-14")))
      .toEqual({ usedDays: 1, deductDays: 0, returnDays: 0, projectedDays: 1 });
  });

  it("앞으로 쓸 연차도 바꾸지 않거나 같은 일수로 날짜만 옮기면 변동이 없다", () => {
    expect(change({ "2026-12-17": 1 }, leave("2026-12-17"), leave("2026-12-18")))
      .toEqual({ usedDays: 1, deductDays: 0, returnDays: 0, projectedDays: 1 });
  });

  it("지난 날짜도 저장 전 새로 넣은 연차는 차감 예정으로 잡는다", () => {
    expect(change({}, null, leave("2026-12-14")))
      .toEqual({ usedDays: 0, deductDays: 1, returnDays: 0, projectedDays: 1 });
  });

  it("지난 연차를 늘리면 늘어난 일수만 추가 차감 예정으로 잡는다", () => {
    expect(change({ "2026-12-14": 0.5 }, half("2026-12-14"), leave("2026-12-14")))
      .toEqual({ usedDays: 0.5, deductDays: 0.5, returnDays: 0, projectedDays: 1 });
  });

  it("지난 날짜에서 앞으로 쓸 날짜로 옮기면 날짜 구간별로 반환과 차감을 나눈다", () => {
    expect(change({ "2026-12-14": 1 }, leave("2026-12-14"), leave("2026-12-16")))
      .toEqual({ usedDays: 0, deductDays: 1, returnDays: 1, projectedDays: 1 });
  });

  it("앞으로 쓸 연차는 차감 예정으로 잡는다", () => {
    expect(change({}, null, leave("2026-12-16", "2026-12-17")))
      .toEqual({ usedDays: 0, deductDays: 2, returnDays: 0, projectedDays: 2 });
  });

  it("오늘을 걸친 기간도 날짜별로 더해 전체를 차감 예정으로 잡는다", () => {
    expect(change({}, null, leave("2026-12-14", "2026-12-17")))
      .toEqual({ usedDays: 0, deductDays: 4, returnDays: 0, projectedDays: 4 });
  });

  it("수정으로 줄어든 일수만 반환 예정, 늘어난 일수만 차감 예정으로 잡는다", () => {
    expect(change({ "2026-12-17": 1 }, leave("2026-12-17"), half("2026-12-17")))
      .toEqual({ usedDays: 0.5, deductDays: 0, returnDays: 0.5, projectedDays: 0.5 });
    expect(change({ "2026-12-17": 0.5 }, half("2026-12-17"), leave("2026-12-17", "2026-12-18")))
      .toEqual({ usedDays: 0.5, deductDays: 1.5, returnDays: 0, projectedDays: 2 });
  });

  it("지난 연차를 줄이면 줄어든 만큼 반환 예정으로 잡는다", () => {
    expect(change({ "2026-12-14": 1 }, leave("2026-12-14"), half("2026-12-14")))
      .toEqual({ usedDays: 0.5, deductDays: 0, returnDays: 0.5, projectedDays: 0.5 });
  });

  it("연차 기간 안의 기존 반차는 연차에 합쳐지므로 차이만 차감 예정으로 잡는다", () => {
    expect(change({ "2026-12-17": 0.5 }, null, leave("2026-12-16", "2026-12-17")))
      .toEqual({ usedDays: 0.5, deductDays: 1.5, returnDays: 0, projectedDays: 2 });
  });

  it("여러 날짜 연차 중 하루만 반차로 바꾸면 그 하루의 차이만 반환 예정으로 잡는다", () => {
    expect(change({ "2026-12-16": 1, "2026-12-17": 1, "2026-12-18": 1 }, leave("2026-12-17"), half("2026-12-17")))
      .toEqual({ usedDays: 2.5, deductDays: 0, returnDays: 0.5, projectedDays: 2.5 });
  });

  it("연차가 아닌 근무 상황을 고르면 기존 연차 전체를 반환 예정으로 잡는다", () => {
    expect(change({ "2026-12-16": 1, "2026-12-17": 1 }, leave("2026-12-16", "2026-12-17"), { type: "BUSINESS_TRIP", startDate: "2026-12-16", endDate: "2026-12-17" }))
      .toEqual({ usedDays: 0, deductDays: 0, returnDays: 2, projectedDays: 0 });
  });
});
