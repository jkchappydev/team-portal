import type { WorkStatusType } from "../api/workStatuses";

// 하루 안에서 표시되는 종류 순서 (서버 정렬과 동일)
export const TYPE_ORDER: WorkStatusType[] = ["LEAVE", "HALF_DAY", "QUARTER_DAY", "OFFICIAL_LEAVE", "BUSINESS_TRIP", "OUTSIDE_WORK", "OTHER"];

export const TYPE_LABELS: Record<WorkStatusType, string> = {
  LEAVE: "연차",
  HALF_DAY: "반차",
  QUARTER_DAY: "반반차",
  OFFICIAL_LEAVE: "공가",
  BUSINESS_TRIP: "출장",
  OUTSIDE_WORK: "외근",
  OTHER: "기타",
};

// 종류별 칩 색상 (연차 파랑, 반차 초록, 반반차 주황, 공가 청록, 출장 보라, 외근 빨강, 기타 회색)
// 반반차는 노란색이면 오늘 칸 강조색(옅은 노랑)과 겹쳐 안 보여 주황
export const TYPE_COLORS: Record<WorkStatusType, string> = {
  LEAVE: "blue",
  HALF_DAY: "green",
  QUARTER_DAY: "orange",
  OFFICIAL_LEAVE: "teal",
  BUSINESS_TRIP: "violet",
  OUTSIDE_WORK: "red",
  OTHER: "gray",
};

// 종류색 (근무 상황 한 줄 앞 점·범례 공용), 인라인 스타일이라 light-dark()를 그대로 씀
export function chipBarColor(color: string): string {
  return color === "gray"
    ? "var(--mantine-color-gray-5)"
    : `light-dark(var(--mantine-color-${color}-6), var(--mantine-color-${color}-5))`;
}
