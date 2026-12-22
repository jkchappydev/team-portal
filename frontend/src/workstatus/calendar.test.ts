import { describe, expect, it } from "vitest";
import type { WorkStatusDto } from "../api/workStatuses";
import { annualLeaveDays, buildMonthGrid, expandByDate, formatDateRange, leaveWeekRangeLabel, parseMonthParam } from "./calendar";

function item(id: number, startDate: string, endDate: string): WorkStatusDto {
  return {
    id, memberId: 1, memberName: "홍길동", type: "BUSINESS_TRIP", startDate, endDate,
    halfDayPeriod: null, startTime: null, endTime: null, place: "일본", content: null, label: `항목${id}`,
  };
}

describe("annualLeaveDays", () => {
  it("기간 연차는 집계 연도에 속한 평일만 차감한다", () => {
    const leave = { ...item(1, "2026-12-31", "2027-01-04"), type: "LEAVE" as const };
    expect(annualLeaveDays(leave, 2026)).toBe(1);
    expect(annualLeaveDays(leave, 2027)).toBe(2);
    expect(annualLeaveDays(leave, 2028)).toBe(0);
  });

  it("반차·반반차는 해당 연도의 시작일에만 차감하고 공가는 차감하지 않는다", () => {
    const day = item(1, "2026-12-31", "2026-12-31");
    expect(annualLeaveDays({ ...day, type: "HALF_DAY" }, 2026)).toBe(0.5);
    expect(annualLeaveDays({ ...day, type: "QUARTER_DAY" }, 2026)).toBe(0.25);
    expect(annualLeaveDays({ ...day, type: "HALF_DAY" }, 2027)).toBe(0);
    expect(annualLeaveDays({ ...day, type: "OFFICIAL_LEAVE" }, 2026)).toBe(0);
  });
});

describe("buildMonthGrid", () => {
  it("2026-11은 일요일 시작, 1일(일)이 첫 칸이고 토요일 11/7은 weekend", () => {
    const grid = buildMonthGrid(2026, 11);
    expect(grid[0][0]).toEqual({ date: "2026-11-01", inMonth: true, weekend: true });
    expect(grid[0][6]).toEqual({ date: "2026-11-07", inMonth: true, weekend: true });
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid.at(-1)!.at(-1)!.date).toBe("2026-12-05");
  });

  it("2026-10은 앞 달 9/27(일)부터 시작한다", () => {
    const grid = buildMonthGrid(2026, 10);
    expect(grid[0][0]).toEqual({ date: "2026-09-27", inMonth: false, weekend: true });
    expect(grid[0][4].date).toBe("2026-10-01");
  });
});

describe("expandByDate", () => {
  it.each(["BUSINESS_TRIP", "OUTSIDE_WORK"] as const)("%s은 주말에도 표시한다", (type) => {
    const map = expandByDate([{ ...item(1, "2026-08-01", "2026-08-03"), type }], 2026, 8);
    expect([...map.keys()].sort()).toEqual(["2026-08-01", "2026-08-02", "2026-08-03"]);
  });

  it.each(["LEAVE", "HALF_DAY", "QUARTER_DAY", "OFFICIAL_LEAVE", "OTHER"] as const)("%s는 주말에 표시하지 않는다", (type) => {
    const map = expandByDate([{ ...item(1, "2026-11-13", "2026-11-16"), type }], 2026, 11);
    expect([...map.keys()].sort()).toEqual(["2026-11-13", "2026-11-16"]);
  });

  it("조회한 달 밖의 날짜는 제외한다", () => {
    const map = expandByDate([item(1, "2026-10-30", "2026-11-03")], 2026, 11);
    expect([...map.keys()].sort()).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
  });

  it("같은 날 여러 항목은 입력 순서를 유지", () => {
    const map = expandByDate([item(2, "2026-11-04", "2026-11-04"), item(1, "2026-11-04", "2026-11-05")], 2026, 11);
    expect(map.get("2026-11-04")!.map((i) => i.id)).toEqual([2, 1]);
  });
});

describe("leaveWeekRangeLabel", () => {
  it("1일이 일요일인 2026-11의 1주는 11/2(월) ~ 11/6(금)", () => {
    expect(leaveWeekRangeLabel(2026, 11, 1)).toBe("11/2(월) ~ 11/6(금)");
    expect(leaveWeekRangeLabel(2026, 11, 5)).toBe("11/30(월)");
  });

  it("1일이 목요일인 2026-10의 1주는 달 안의 평일만 표시", () => {
    expect(leaveWeekRangeLabel(2026, 10, 1)).toBe("10/1(목) ~ 10/2(금)");
    expect(leaveWeekRangeLabel(2026, 10, 5)).toBe("10/26(월) ~ 10/30(금)");
  });

  it("1일이 토요일인 2026-08의 1주는 일요일 시작 주의 8/3(월) ~ 8/7(금)", () => {
    expect(leaveWeekRangeLabel(2026, 8, 1)).toBe("8/3(월) ~ 8/7(금)");
    expect(leaveWeekRangeLabel(2026, 8, 5)).toBe("8/31(월)");
  });

  it("달 안에 평일이 없는 주는 null", () => {
    expect(leaveWeekRangeLabel(2026, 2, 5)).toBeNull();
  });
});

describe("parseMonthParam", () => {
  it("YYYY-MM 주소 값만 연·월로 바꾼다", () => {
    expect(parseMonthParam("2026-12")).toEqual({ year: 2026, month: 12 });
    expect(parseMonthParam("2026-13")).toBeNull();
    expect(parseMonthParam("abc")).toBeNull();
    expect(parseMonthParam(null)).toBeNull();
  });
});

describe("formatDateRange", () => {
  it("하루면 날짜 하나, 여러 날이면 시작 ~ 끝으로 표시한다", () => {
    expect(formatDateRange("2026-11-20", "2026-11-20")).toBe("11/20(금)");
    expect(formatDateRange("2026-12-03", "2026-12-04")).toBe("12/3(목) ~ 12/4(금)");
  });
});
