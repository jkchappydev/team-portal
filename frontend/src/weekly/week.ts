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

// "12월 1주차", withYear면 "2026년 12월 1주차" (그 주 목요일이 속한 연·월 기준, 연말·연초와 월말·월초에 걸친 주도 한 달로 셈)
export function weekTitle(week: string, withYear = false): string {
  const d = parse(week);
  const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3);
  const title = `${thursday.getMonth() + 1}월 ${Math.ceil(thursday.getDate() / 7)}주차`;
  return withYear ? `${thursday.getFullYear()}년 ${title}` : title;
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
