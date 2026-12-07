import { describe, expect, it } from "vitest";
import { formatDate, formatPeriod, fromLocalInput, inUse, monthRange, toLocalInput } from "./loanTime";

describe("노트북 대여 시각", () => {
  it("같은 날은 시각만, 다른 날은 날짜까지 보여 준다", () => {
    expect(formatPeriod(new Date(2026, 11, 7, 10).toISOString(), new Date(2026, 11, 7, 12).toISOString())).toBe("12/7(월) 10:00~12:00");
    expect(formatPeriod(new Date(2026, 11, 7, 10).toISOString(), new Date(2026, 11, 9, 18).toISOString()))
      .toBe("12/7(월) 10:00 ~ 12/9(수) 18:00");
    expect(formatDate("2026-12-08")).toBe("12/8(화)");
  });

  it("입력 칸 값과 날짜를 오가고, 달 범위와 사용 중 여부를 계산한다", () => {
    const date = new Date(2026, 11, 7, 9, 5);
    expect(toLocalInput(date)).toBe("2026-12-07T09:05");
    expect(fromLocalInput("2026-12-07T09:05")?.getTime()).toBe(date.getTime());
    expect(fromLocalInput("")).toBeNull();
    expect(monthRange(2026, 11)).toEqual({ from: new Date(2026, 11, 1), to: new Date(2027, 0, 1) });
    const loan = { startsAt: new Date(2026, 11, 7, 9).toISOString(), endsAt: new Date(2026, 11, 7, 11).toISOString(), returnedOn: null };
    expect(inUse(loan, date)).toBe(true);
    expect(inUse({ ...loan, returnedOn: "2026-12-07" }, date)).toBe(false);
  });
});
