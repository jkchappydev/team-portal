// 오늘·이번 주·이번 달 강조: 글래스 화면은 공통 토큰(index.css --glass-today-*), 글래스 밖은 기존 값
// 오늘 칸·연차 표 이번 주 열·메인 오늘 카드 바탕
export const CURRENT_HIGHLIGHT_BACKGROUND = "var(--glass-today-bg, light-dark(#fffdf0, rgba(255, 212, 59, 0.07)))";
// 연차 표 이번 달 열 바탕 (다크 글래스에서는 이번 주보다 옅음)
export const CURRENT_MONTH_HIGHLIGHT_BACKGROUND = "var(--glass-today-month-bg, light-dark(#fffdf0, rgba(255, 212, 59, 0.07)))";
// 강조 선 (글래스 다크는 아이스 블루, 라이트는 흰 바탕에서 보이게 한 단계 진한 노랑)
export const CURRENT_HIGHLIGHT_LINE = "var(--glass-today-ring, light-dark(#f59f00, rgba(252, 196, 25, 0.95)))";
// 달력 칸처럼 칸 경계선이 따로 있는 곳: 안쪽 그림자로 테두리 (칸 크기가 바뀌지 않게)
export const CURRENT_HIGHLIGHT_RING = `inset 0 0 0 1px ${CURRENT_HIGHLIGHT_LINE}`;
// 카드처럼 자기 테두리가 있는 곳: 테두리 색
export const CURRENT_HIGHLIGHT_BORDER_COLOR = CURRENT_HIGHLIGHT_LINE;

// 보고 있는 연도가 올해면 이번 달(1~12), 아니면 null
export function currentMonthOf(year: number, now: Date = new Date()): number | null {
  return now.getFullYear() === year ? now.getMonth() + 1 : null;
}

// 보고 있는 연도가 올해면 오늘이 속한 연차 표 칸(월·주), 아니면 null
// 주 번호는 백엔드 LeaveWeek.weekOfMonth와 같은 규칙 (일요일 시작, 그 달 평일이 처음 나오는 주가 1주)
export function currentWeekOf(year: number, now: Date = new Date()): { month: number; week: number } | null {
  if (now.getFullYear() !== year) return null;
  const month = now.getMonth() + 1;
  const firstWeekday = new Date(year, month - 1, 1);
  while (firstWeekday.getDay() === 0 || firstWeekday.getDay() === 6) firstWeekday.setDate(firstWeekday.getDate() + 1);
  const sundayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
  const days = Math.round((sundayOf(now).getTime() - sundayOf(firstWeekday).getTime()) / 86_400_000);
  return { month, week: Math.max(1, Math.floor(days / 7) + 1) };
}
