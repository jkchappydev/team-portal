import { describe, expect, it } from "vitest";
import { addWeeks, currentWeek, monthWeeks, weekDates, weekFromParam, weekOfMonth, weekRange, weekTitle } from "./week";

describe("주간보고 주 계산", () => {
  it("이번 주 월요일 (토요일은 지난 주, 일요일은 다가오는 주)", () => {
    expect(currentWeek(new Date(2026, 11, 2))).toBe("2026-11-30");
    expect(currentWeek(new Date(2026, 11, 5))).toBe("2026-11-30");
    expect(currentWeek(new Date(2026, 11, 6))).toBe("2026-12-07");
  });

  it("주소 값은 월요일 날짜만 받는다", () => {
    const now = new Date(2026, 11, 2);
    expect(weekFromParam("2026-11-23", now)).toBe("2026-11-23");
    for (const bad of [null, "2026-11-24", "abc", "2026-02-30"]) expect(weekFromParam(bad, now)).toBe("2026-11-30");
  });

  it("주 이름은 근무 상황표와 같은 달력 기준이고, 두 달에 걸친 주는 두 주차를 함께 표시한다", () => {
    expect(weekTitle("2026-12-07")).toBe("12월 2주차");
    expect(weekTitle("2026-11-30")).toBe("11월 5주차 · 12월 1주차");
    expect(weekTitle("2026-11-30", true)).toBe("2026년 11월 5주차 · 12월 1주차");
    // 해가 바뀌는 주는 뒤쪽에도 연도
    expect(weekTitle("2026-12-28", true)).toBe("2026년 12월 5주차 · 2027년 1월 1주차");
    // 1월 1일(금)이 있는 주가 1주라 그다음 주는 2주차
    expect(weekTitle("2027-01-04", true)).toBe("2027년 1월 2주차");
    // 1일이 토요일이면 그 주말은 1주로 묶이고 평일이 시작되는 주가 1주
    expect(weekTitle("2027-05-03")).toBe("5월 1주차");
    expect(weekRange("2026-11-30")).toBe("11.30(월) – 12.4(금)");
    expect(weekRange("2026-11-30", false)).toBe("11.30 – 12.4");
    expect(addWeeks("2026-11-30", -1)).toBe("2026-11-23");
  });

  it("월 주차는 연차 표(LeaveWeek)와 같다", () => {
    // 2026-11: 1일 일요일 → 2일(월)이 있는 주가 1주
    expect(weekOfMonth(new Date(2026, 10, 2))).toBe(1);
    expect(weekOfMonth(new Date(2026, 10, 30))).toBe(5);
    // 2026-12: 1일 화요일
    expect(weekOfMonth(new Date(2026, 11, 4))).toBe(1);
    expect(weekOfMonth(new Date(2026, 11, 31))).toBe(5);
    // 2027-05: 1일 토요일 → 1·2일 주말은 1주로
    expect(weekOfMonth(new Date(2027, 4, 1))).toBe(1);
    expect(weekOfMonth(new Date(2027, 4, 3))).toBe(1);
  });

  it("주 고르기 달력은 한 달을 덮는 주의 월요일과 그 주 월~일을 준다", () => {
    // 2026-12: 1일 화요일 → 11.30 주부터 12.28 주까지 5줄
    expect(monthWeeks(2026, 12)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    // 2027-02: 1일 월요일, 28일 일요일 → 4줄
    expect(monthWeeks(2027, 2)).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
    expect(weekDates("2026-12-28").map((d) => d.getDate())).toEqual([28, 29, 30, 31, 1, 2, 3]);
  });
});

