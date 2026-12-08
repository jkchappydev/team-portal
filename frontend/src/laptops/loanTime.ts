// 노트북 대여 시각 표시·입력 도우미 (브라우저 시간대 기준)

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");

// 12/7(월)
export function formatDay(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}(${DAYS[date.getDay()]})`;
}

const time = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

// 같은 날이면 "12/7(월) 10:00~12:00", 다른 날이면 "12/7(월) 10:00 ~ 12/9(수) 18:00"
export function formatPeriod(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const sameDay = start.toDateString() === end.toDateString();
  return sameDay ? `${formatDay(start)} ${time(start)}~${time(end)}` : `${formatDay(start)} ${time(start)} ~ ${formatDay(end)} ${time(end)}`;
}

// YYYY-MM-DD (반납일) → 12/7(월)
export function formatDate(value: string): string {
  const [y, m, d] = value.split("-").map(Number);
  return formatDay(new Date(y, m - 1, d));
}

// <input type="datetime-local"> 값 ↔ Date
export function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${time(date)}`;
}

export function fromLocalInput(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// 그 달 1일 0시 ~ 다음 달 1일 0시
export function monthRange(year: number, month: number): { from: Date; to: Date } {
  return { from: new Date(year, month, 1), to: new Date(year, month + 1, 1) };
}

// 지금 사용 중(시작~끝 사이이고 반납 전)인지
export function inUse(loan: { startsAt: string; endsAt: string; returnedOn: string | null }, now: Date): boolean {
  return !loan.returnedOn && new Date(loan.startsAt) <= now && now < new Date(loan.endsAt);
}

// 날짜(YYYY-MM-DD)·시각(HH:mm) 칸 값 ↔ <input type="datetime-local"> 값
export function splitLocalInput(value: string): { date: string; time: string } {
  const [date = "", time = ""] = value.split("T");
  return { date, time };
}

export function joinLocalInput(date: string, time: string): string {
  return date && time ? `${date}T${time}` : "";
}

// 시각 선택 목록: 30분 단위 00:00~23:30, 예전 예약처럼 30분 단위가 아닌 현재 값은 목록에 끼워 넣음
export function timeOptions(...current: string[]): string[] {
  const options = new Set(Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`));
  current.filter(Boolean).forEach((value) => options.add(value));
  return [...options].sort();
}

// datetime-local 값을 ms만큼 옮김 (값이 비었거나 잘못되면 그대로)
export function shiftLocalInput(value: string, ms: number): string {
  const date = fromLocalInput(value);
  return date ? toLocalInput(new Date(date.getTime() + ms)) : value;
}

// 반납 칸 문구: 사용 종료일에 반납했으면 "반납 완료"만, 다른 날이면 반납한 날을 붙임 (사용 일시와 같은 날짜를 되풀이하지 않음)
export function returnLabel(returnedOn: string, endsAt: string): string {
  const end = new Date(endsAt);
  const endDay = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
  return returnedOn === endDay ? "반납 완료" : `반납 완료 · ${formatDate(returnedOn)}`;
}
