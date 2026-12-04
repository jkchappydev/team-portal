import { thisWeekDays } from "../home/thisWeek";

function parse(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function iso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// 지금 보고할 주의 월요일 (메인 근무 현황과 같은 기준: 토요일은 지난 주, 일요일은 다가오는 주)
export function currentWeek(now: Date = new Date()): string {
  return thisWeekDays(now)[0].date;
}

// 주소의 week 값이 월요일 날짜면 그대로, 아니면 이번 주
export function weekFromParam(value: string | null, now: Date = new Date()): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && parse(value).getDay() === 1 && iso(parse(value)) === value) return value;
  return currentWeek(now);
}

export function addWeeks(week: string, count: number): string {
  const d = parse(week);
  return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + count * 7));
}

// 날짜가 속한 달의 주차 (근무 상황표 연차 표·백엔드 LeaveWeek.weekOfMonth와 같은 계산: 일요일 시작, 그 달 평일이 처음 나오는 주가 1주)
export function weekOfMonth(date: Date): number {
  const firstWeekday = new Date(date.getFullYear(), date.getMonth(), 1);
  while (firstWeekday.getDay() === 0 || firstWeekday.getDay() === 6) firstWeekday.setDate(firstWeekday.getDate() + 1);
  const firstSunday = new Date(firstWeekday.getFullYear(), firstWeekday.getMonth(), firstWeekday.getDate() - firstWeekday.getDay());
  const sunday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
  // 서머타임이 없어도 날짜 차이는 반올림해 주 수로 셈
  const weeks = Math.round((sunday.getTime() - firstSunday.getTime()) / (7 * 86_400_000)) + 1;
  return Math.max(1, weeks);
}

// 주 이름 (근무 상황표와 같은 달력 기준). 월~금이 두 달에 걸치면 두 주차를 함께 표시
// "12월 2주차" · "11월 5주차 · 12월 1주차", withYear면 "2026년 11월 5주차 · 12월 1주차", 해가 바뀌면 뒤쪽에도 연도
export function weekTitle(week: string, withYear = false): string {
  const monday = parse(week);
  const friday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 4);
  const name = (d: Date, year: boolean) => `${year ? `${d.getFullYear()}년 ` : ""}${d.getMonth() + 1}월 ${weekOfMonth(d)}주차`;
  if (monday.getMonth() === friday.getMonth()) return name(monday, withYear);
  return `${name(monday, withYear)} · ${name(friday, withYear && friday.getFullYear() !== monday.getFullYear())}`;
}

// "11.30(월) – 12.4(금)"
export function weekRange(week: string, withDay = true): string {
  const d = parse(week);
  const friday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 4);
  const fmt = (x: Date, day: string) => `${x.getMonth() + 1}.${x.getDate()}${withDay ? `(${day})` : ""}`;
  return `${fmt(d, "월")} – ${fmt(friday, "금")}`;
}

// 그 주 월~금 날짜 (근무 상황 조회용)
export function weekDays(week: string) {
  return thisWeekDays(parse(week));
}

// "12.4 16:02"
export function formatStamp(value: string): string {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}.${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 한 달을 덮는 주들의 월요일 (월~일 줄 기준, 1일이 든 주부터 말일이 든 주까지) — 주 고르기 달력용
export function monthWeeks(year: number, month: number): string[] {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const monday = new Date(first.getFullYear(), first.getMonth(), first.getDate() - ((first.getDay() + 6) % 7));
  const weeks: string[] = [];
  for (let d = monday; d <= last; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) weeks.push(iso(d));
  return weeks;
}

// 그 주 월~일 7일 (주 고르기 달력의 한 줄)
export function weekDates(week: string): Date[] {
  const d = parse(week);
  return Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
}
