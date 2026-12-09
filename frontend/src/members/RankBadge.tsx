import { Badge } from "@mantine/core";
import type { CSSProperties, ReactNode } from "react";
import { JOB_RANKS } from "../api/members";
import type { JobRank } from "../api/members";

export type BadgeTone = "pink" | "violet" | "blue" | "teal" | "yellow" | "lime" | "green" | "red" | "gray";

// 직책·권한·상태 배지: 옅은 바탕·같은 계열 테두리·진한 글자 (색은 index.css의 .tone-badge[data-tone])
export function ToneBadge({ tone, children, style }: { tone: BadgeTone; children: ReactNode; style?: CSSProperties }) {
  return (
    <Badge variant="default" size="sm" className="tone-badge" data-tone={tone} style={style}>
      {children}
    </Badge>
  );
}

// 직책별 색 (팀장 파랑, 책임 청록, 선임 노랑, 본부장 보라, 상무 분홍)
const RANK_TONES: Record<JobRank, BadgeTone> = {
  EXECUTIVE: "pink", HEAD: "violet", TEAM_LEAD: "blue", RESPONSIBLE: "teal", SENIOR: "yellow",
};

// 직책 배지 (팀원 목록·관리 표와 사이드바 이름 옆에서 같은 모양으로 사용)
// style: 놓인 곳에 맞춘 모양 (예: 누를 수 있는 버튼 안이면 손가락 커서)
export function RankBadge({ rank, style }: { rank: JobRank; style?: CSSProperties }) {
  return (
    <ToneBadge tone={RANK_TONES[rank]} style={style}>
      {JOB_RANKS.find((r) => r.value === rank)?.label}
    </ToneBadge>
  );
}
