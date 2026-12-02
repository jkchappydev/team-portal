import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { listRecentChanges, listUnreadChanges } from "../api/notifications";
import { highlightState } from "../documents/changeHighlight";

// 수정된 게시글 열기: 페이지를 열면 확인 처리되므로 그 전에 바뀐 블록을 받아 함께 넘김
// 받지 못하면(삭제·네트워크 오류 등) 표시 없이 평소처럼 엶
// recent: 읽음 여부와 상관없이 마지막으로 고친 부분을 표시 (메인 최근 수정된 게시글), 기본은 확인하지 않은 다른 사람 수정만 (알림)
export function useOpenUpdatedDocument(mode: "unread" | "recent" = "unread"): (documentId: number, path: string) => Promise<void> {
  const navigate = useNavigate();
  return useCallback(async (documentId: number, path: string) => {
    let blockIds: string[] = [];
    try {
      blockIds = await (mode === "recent" ? listRecentChanges : listUnreadChanges)(documentId);
    } catch {
      blockIds = [];
    }
    navigate(path, blockIds.length > 0 ? { state: highlightState(blockIds) } : undefined);
  }, [navigate, mode]);
}
