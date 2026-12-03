import { describe, expect, it } from "vitest";
import { addWeeks, currentWeek, weekFromParam, weekRange, weekTitle } from "./week";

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

  it("주 이름과 기간 (목요일이 속한 달 기준)", () => {
    expect(weekTitle("2026-11-30")).toBe("12월 1주차");
    expect(weekTitle("2026-12-28")).toBe("12월 5주차");
    // 연도도 목요일 기준: 12.28–1.1 주는 2026년, 그다음 주는 2027년
    expect(weekTitle("2026-12-28", true)).toBe("2026년 12월 5주차");
    expect(weekTitle("2027-01-04", true)).toBe("2027년 1월 1주차");
    // 목요일이 새해면 새해 1월 1주차
    expect(weekTitle("2029-12-31", true)).toBe("2030년 1월 1주차");
    expect(weekRange("2026-11-30")).toBe("11.30(월) – 12.4(금)");
    expect(weekRange("2026-11-30", false)).toBe("11.30 – 12.4");
    expect(addWeeks("2026-11-30", -1)).toBe("2026-11-23");
  });
});
