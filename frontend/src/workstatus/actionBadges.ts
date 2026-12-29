import type { WorkStatusHistoryDto } from "../api/workStatuses";
import type { BadgeTone } from "../members/RankBadge";

// 근무 상황 변경 종류 배지 (수정 알림 종, 입력 창 변경 이력 공용)
export const ACTION_BADGES: Record<WorkStatusHistoryDto["action"], { label: string; tone: BadgeTone }> = {
  CREATED: { label: "등록", tone: "teal" },
  UPDATED: { label: "수정", tone: "blue" },
  DELETED: { label: "삭제", tone: "red" },
};
