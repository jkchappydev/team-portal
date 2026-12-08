import type { WorkStatusDto } from "../api/workStatuses";
import { TYPE_COLORS, chipBarColor } from "./types";

// 근무 상황 한 줄: 종류색 짧은 세로 막대 + 이름(일반 글자) + 종류·장소(옅은 글자), 근무 상황표·메인 화면 공용
// 라벨은 서버에서 "이름 종류(세부)" 형태로 오므로 이름 뒤를 옅게 표시
export function StatusLabel({ item }: { item: WorkStatusDto }) {
  const prefix = `${item.memberName} `;
  const detail = item.label.startsWith(prefix) ? item.label.slice(prefix.length) : null;
  return (
    <span className="ws-label">
      <span aria-hidden className="ws-label-bar" style={{ background: chipBarColor(TYPE_COLORS[item.type]) }} />
      {detail === null ? (
        <span>{item.label}</span>
      ) : (
        <span>{item.memberName} <span className="ws-label-detail">{detail}</span></span>
      )}
    </span>
  );
}
