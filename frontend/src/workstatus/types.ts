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

// 근무 상황 칩: 옅은 배경 + 진한 글자 (다크 모드는 밝은 글자), 근무 상황표와 메인 화면이 같이 씀
// 오늘·주말 칸처럼 색 있는 바탕 위에서도 칩 경계가 보이게 같은 색 계열 얇은 테두리(크기는 안 바뀌게 안쪽 그림자)
// 인라인 스타일이라 운영 빌드 CSS 압축기를 거치지 않아 light-dark()를 그대로 쓸 수 있음
export function chipColors(color: string) {
  return {
    background: `light-dark(var(--mantine-color-${color}-0), color-mix(in srgb, var(--mantine-color-${color}-9) 30%, transparent))`,
    color: `light-dark(var(--mantine-color-${color}-9), var(--mantine-color-${color}-1))`,
    boxShadow: `inset 0 0 0 1px light-dark(var(--mantine-color-${color}-2), color-mix(in srgb, var(--mantine-color-${color}-7) 50%, transparent))`,
  };
}
