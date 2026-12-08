import { describe, expect, it } from "vitest";
import { formatDate, formatPeriod, fromLocalInput, inUse, joinLocalInput, monthRange, returnLabel, shiftLocalInput, splitLocalInput, timeOptions, toLocalInput } from "./loanTime";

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

describe("노트북 예약 날짜·시각 칸", () => {
  it("datetime-local 값을 날짜와 시각으로 나누고 다시 합친다", () => {
    expect(splitLocalInput("2026-12-08T15:00")).toEqual({ date: "2026-12-08", time: "15:00" });
    expect(joinLocalInput("2026-12-08", "15:00")).toBe("2026-12-08T15:00");
    expect(joinLocalInput("", "15:00")).toBe("");
  });

  it("시각 목록은 30분 단위이고 단위에 맞지 않는 현재 값을 순서대로 끼워 넣는다", () => {
    const options = timeOptions("14:15");
    expect(options).toHaveLength(49);
    expect(options.slice(28, 31)).toEqual(["14:00", "14:15", "14:30"]);
    expect(timeOptions()[0]).toBe("00:00");
  });

  it("시작을 옮길 때 사용 시간만큼 종료도 옮기며 날짜가 넘어가도 맞게 계산한다", () => {
    expect(shiftLocalInput("2026-12-08T23:00", 2 * 3_600_000)).toBe("2026-12-09T01:00");
    expect(shiftLocalInput("", 3_600_000)).toBe("");
  });
});

describe("노트북 반납 칸 문구", () => {
  it("사용 종료일에 반납하면 날짜를 되풀이하지 않고, 다른 날 반납하면 반납한 날을 붙인다", () => {
    const endsAt = new Date(2026, 11, 8, 17, 0).toISOString();
    expect(returnLabel("2026-12-08", endsAt)).toBe("반납 완료");
    expect(returnLabel("2026-12-09", endsAt)).toBe("반납 완료 · 12/9(수)");
  });
});
