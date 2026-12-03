import { describe, expect, it } from "vitest";
import type { WorkStatusDto } from "../api/workStatuses";
import { leaveChain } from "./leaveChain";

const leave = (id: number, startDate: string, endDate = startDate, memberId = 1, type: WorkStatusDto["type"] = "LEAVE") => ({
  id, memberId, memberName: "", type, startDate, endDate, halfDayPeriod: null, startTime: null, endTime: null,
  place: null, content: null, label: "",
}) as WorkStatusDto;

describe("이어진 연차 묶음", () => {
  it("하루씩 따로 등록한 연차를 앞뒤로 이어서 모으고, 주말만 낀 경우도 이어진 것으로 본다", () => {
    // 2026-11-05(목), 06(금), 09(월), 11(수)
    const items = [leave(1, "2026-11-05"), leave(2, "2026-11-06"), leave(3, "2026-11-09"), leave(4, "2026-11-11")];
    expect(leaveChain(items[1], items).map((i) => i.id)).toEqual([1, 2, 3]);
    expect(leaveChain(items[3], items).map((i) => i.id)).toEqual([4]);
  });

  it("다른 팀원·다른 종류는 묶지 않는다", () => {
    const items = [leave(1, "2026-11-05"), leave(2, "2026-11-06", "2026-11-06", 2), leave(3, "2026-11-06", "2026-11-06", 1, "OTHER")];
    expect(leaveChain(items[0], items).map((i) => i.id)).toEqual([1]);
    expect(leaveChain(items[2], items).map((i) => i.id)).toEqual([3]);
  });
});
