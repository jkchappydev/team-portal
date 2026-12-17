import { Link } from "react-router-dom";
import type { WeeklyReportItem } from "../api/weeklyReports";
import { ToneBadge } from "../members/RankBadge";

// 주간 업무 항목 내용: 작성 화면 오른쪽 목록(일정·수정한 페이지)에서 가져온 항목은 눌러서 그 페이지로 이동
// (일정은 일정이 든 페이지로 문서 화면이 넘겨 줌)
export function ItemContent({ item }: { item: Pick<WeeklyReportItem, "content" | "documentId"> }) {
  if (item.documentId === null) return <>{item.content}</>;
  return <Link className="wr-item-link" to={`/documents/${item.documentId}`}>{item.content}</Link>;
}

// 업무 진행 상태 배지 (메인 이번 주 주간 업무·모아보기 공통): 진행률 1~99%는 진행(초록), 100%는 완료(파랑)
// 진행률을 적지 않았거나 0%(일정에서 가져온 시작 전 작업·화살표로 들어간 0 포함)면 붙이지 않음
// 내용이 길어도 배지는 줄바꿈·축소되지 않음
export function ItemProgressBadge({ progress }: { progress: number | null }) {
  if (progress === null || progress <= 0) return null;
  const ongoing = progress < 100;
  return (
    <ToneBadge tone={ongoing ? "green" : "blue"} style={{ flexShrink: 0, whiteSpace: "nowrap", textTransform: "none" }}>
      {ongoing ? "진행" : "완료"}
    </ToneBadge>
  );
}
