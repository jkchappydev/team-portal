import type { WorkStatusDto } from "../api/workStatuses";

export interface CalendarDay {
  date: string;
  inMonth: boolean;
  weekend: boolean;
}

const DAY_MS = 86_400_000;

// 타임존 영향을 피하려고 UTC 기준으로 날짜 문자열을 다룸
function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function toDateString(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function isWeekend(ms: number): boolean {
  const dow = new Date(ms).getUTCDay();
  return dow === 0 || dow === 6;
}

// 일요일 시작 주 단위 달력 격자 생성 (앞뒤 달 날짜는 inMonth=false)
export function buildMonthGrid(year: number, month: number): CalendarDay[][] {
  const first = Date.UTC(year, month - 1, 1);
  const last = Date.UTC(year, month, 0);
  const offset = new Date(first).getUTCDay();
  const start = first - offset * DAY_MS;
  const weekCount = Math.ceil((offset + (last - first) / DAY_MS + 1) / 7);

  const weeks: CalendarDay[][] = [];
  for (let w = 0; w < weekCount; w++) {
    const week: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const ms = start + (w * 7 + d) * DAY_MS;
      week.push({ date: toDateString(ms), inMonth: ms >= first && ms <= last, weekend: isWeekend(ms) });
    }
    weeks.push(week);
  }
  return weeks;
}

// 출장·외근은 주말 근무가 있어 주말에도 표시, 휴무·기타는 평일에만 표시
function showsOnWeekend(type: WorkStatusDto["type"]): boolean {
  return type === "BUSINESS_TRIP" || type === "OUTSIDE_WORK";
}

// 기간 항목을 해당 월 안에서 날짜별로 배치 (출장·외근이 아니면 주말 제외)
export function expandByDate(
  items: WorkStatusDto[],
  year: number,
  month: number,
): Map<string, WorkStatusDto[]> {
  const monthStart = Date.UTC(year, month - 1, 1);
  const monthEnd = Date.UTC(year, month, 0);
  const result = new Map<string, WorkStatusDto[]>();

  for (const item of items) {
    const from = Math.max(toUtc(item.startDate), monthStart);
    const to = Math.min(toUtc(item.endDate), monthEnd);
    for (let ms = from; ms <= to; ms += DAY_MS) {
      if (isWeekend(ms) && !showsOnWeekend(item.type)) continue;
      const key = toDateString(ms);
      const list = result.get(key);
      if (list) list.push(item);
      else result.set(key, [item]);
    }
  }
  return result;
}

// 연차 집계와 같은 기준으로 대상 연도에 차감되는 일수 계산
export function annualLeaveDays(item: Pick<WorkStatusDto, "type" | "startDate" | "endDate">, year: number): number {
  let days = 0;
  for (const amount of annualLeaveDaysByDate(item, year).values()) days += amount;
  return days;
}

// 날짜별 연차 차감량 (백엔드 AnnualLeaveService와 같은 기준: 연도 안 날짜만, 기간 연차는 주말 제외)
export function annualLeaveDaysByDate({ type, startDate, endDate }: Pick<WorkStatusDto, "type" | "startDate" | "endDate">, year: number): Map<string, number> {
  const result = new Map<string, number>();
  if (type === "HALF_DAY" || type === "QUARTER_DAY") {
    if (Number(startDate.slice(0, 4)) === year) result.set(startDate, type === "HALF_DAY" ? 0.5 : 0.25);
    return result;
  }
  if (type !== "LEAVE") return result;

  const from = Math.max(toUtc(startDate), Date.UTC(year, 0, 1));
  const to = Math.min(toUtc(endDate), Date.UTC(year, 11, 31));
  for (let ms = from; ms <= to; ms += DAY_MS) {
    if (!isWeekend(ms)) result.set(toDateString(ms), 1);
  }
  return result;
}

const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

function formatShortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WEEKDAY_NAMES[d.getUTCDay()]})`;
}

// 연차 표의 월-주 칸이 가리키는 평일(월~금) 범위 라벨 (백엔드 LeaveWeek.weekOfMonth와 같은 주 계산)
export function leaveWeekRangeLabel(year: number, month: number, week: number): string | null {
  const monthStart = Date.UTC(year, month - 1, 1);
  const monthEnd = Date.UTC(year, month, 0);
  let firstWeekday = monthStart;
  while (isWeekend(firstWeekday)) firstWeekday += DAY_MS;
  // 일요일 시작 주 (근무 상황표 달력과 같음)
  const firstSunday = firstWeekday - new Date(firstWeekday).getUTCDay() * DAY_MS;
  const sunday = firstSunday + (week - 1) * 7 * DAY_MS;
  // 해당 달에 속한 월~금만 범위로 사용
  const from = Math.max(sunday + DAY_MS, monthStart);
  const to = Math.min(sunday + 5 * DAY_MS, monthEnd);
  if (from > to) return null;
  return from === to ? formatShortDate(from) : `${formatShortDate(from)} ~ ${formatShortDate(to)}`;
}

// "2026-11" 형태의 월 주소 값을 연·월로 (형식이 다르면 null)
export function parseMonthParam(value: string | null): { year: number; month: number } | null {
  const match = value?.match(/^(\d{4})-(\d{1,2})$/);
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : null;
}

// 기준 달에서 delta개월 옮긴 연·월 (연도 경계 포함)
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

// 근무 상황 기간을 "11/20(금)" 또는 "11/20(금) ~ 11/21(토)"처럼 짧게 표시 (날짜는 YYYY-MM-DD)
export function formatDateRange(start: string, end: string): string {
  const toMs = (value: string) => {
    const [y, m, d] = value.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const from = toMs(start);
  const to = toMs(end);
  return from === to ? formatShortDate(from) : `${formatShortDate(from)} ~ ${formatShortDate(to)}`;
}
