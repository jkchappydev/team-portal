// 날짜 칸 읽기 이름: "2026년 12월 15일" (Mantine 기본값은 "15 12월 2026")
export function dayLabel(date: string) {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  return `${year}년 ${month}월 ${day}일`;
}
