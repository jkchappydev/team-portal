import { Link } from "react-router-dom";
import type { WeeklyReportItem } from "../api/weeklyReports";

// 주간 업무 항목 내용: 작성 화면 오른쪽 목록(일정·수정한 페이지)에서 가져온 항목은 눌러서 그 페이지로 이동
// (일정은 일정이 든 페이지로 문서 화면이 넘겨 줌)
export function ItemContent({ item }: { item: Pick<WeeklyReportItem, "content" | "documentId"> }) {
  if (item.documentId === null) return <>{item.content}</>;
  return <Link className="wr-item-link" to={`/documents/${item.documentId}`}>{item.content}</Link>;
}
