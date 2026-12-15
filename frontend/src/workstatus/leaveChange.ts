import type { AnnualLeaveSummaryDto } from "../api/annualLeaves";
import type { WorkStatusDto } from "../api/workStatuses";
import { annualLeaveDaysByDate } from "./calendar";

type LeaveItem = Pick<WorkStatusDto, "type" | "startDate" | "endDate">;

export interface LeaveChange {
  // 저장된 사용량 중 그대로 남는 일수 (저장한 변경은 서버 응답에 이미 들어 있어 여기에 합쳐짐)
  usedDays: number;
  // 저장 전 변경으로 늘어나는 차감량
  deductDays: number;
  // 기존 등록 건에서 줄어들어 돌려받는 일수
  returnDays: number;
  // 저장 후 총 사용량
  projectedDays: number;
}

// 저장한 근무 상황 기준 날짜별 차감량 (서버 연차 표 응답)
function savedByDate(balance: AnnualLeaveSummaryDto): Map<string, number> {
  const result = new Map<string, number>();
  for (const week of balance.weeklyUsages) {
    for (const day of week.dates ?? []) result.set(day.date, (result.get(day.date) ?? 0) + (day.days ?? 0));
  }
  return result;
}

// 입력 창 값을 저장했을 때의 연차 변동 (날짜별로 계산한 뒤 오늘까지(사용한 날)와 이후(쓸 날)로 나눠 합산)
// 저장 전 변경은 지난 날짜여도 차감·반환 예정으로 보이고, 같은 구간 안에서 날짜만 옮긴 것은 변동 없음
// replaced: 저장하면 사라지는 기존 등록 건의 날짜 (수정 중인 항목, 하루만 바꾸면 그 하루)
// 연차는 날짜가 겹치는 다른 휴무를 흡수하므로 (WorkStatusService.mergeInto) 기간 안 기존 차감량을 한 번만 셈
export function leaveChange({ balance, replaced, next, year, today }: {
  balance: AnnualLeaveSummaryDto;
  replaced: LeaveItem | null;
  next: LeaveItem | null;
  year: number;
  today: string;
}): LeaveChange {
  const saved = savedByDate(balance);
  const removed = replaced ? annualLeaveDaysByDate(replaced, year) : new Map<string, number>();
  const added = next ? annualLeaveDaysByDate(next, year) : new Map<string, number>();
  const absorbs = next?.type === "LEAVE";

  let pastDelta = 0;
  let futureDelta = 0;
  for (const date of new Set([...removed.keys(), ...added.keys()])) {
    const own = removed.get(date) ?? 0;
    const others = absorbs && added.has(date) ? Math.max(0, (saved.get(date) ?? 0) - own) : 0;
    const delta = (added.get(date) ?? 0) - own - others;
    if (date <= today) pastDelta += delta;
    else futureDelta += delta;
  }

  const returnDays = Math.max(0, -pastDelta) + Math.max(0, -futureDelta);
  const deductDays = Math.max(0, pastDelta) + Math.max(0, futureDelta);
  const usedDays = balance.usedDays - returnDays;
  return { usedDays, deductDays, returnDays, projectedDays: usedDays + deductDays };
}
