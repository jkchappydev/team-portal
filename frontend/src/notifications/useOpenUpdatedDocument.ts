import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { listUnreadChanges } from "../api/notifications";
import { highlightState } from "../documents/changeHighlight";

// 수정된 게시글 열기: 페이지를 열면 확인 처리되므로 그 전에 바뀐 블록을 받아 함께 넘김
// 받지 못하면(삭제·네트워크 오류 등) 표시 없이 평소처럼 엶
export function useOpenUpdatedDocument(): (documentId: number, path: string) => Promise<void> {
  const navigate = useNavigate();
  return useCallback(async (documentId: number, path: string) => {
    let blockIds: string[] = [];
    try {
      blockIds = await listUnreadChanges(documentId);
    } catch {
      blockIds = [];
    }
    navigate(path, blockIds.length > 0 ? { state: highlightState(blockIds) } : undefined);
  }, [navigate]);
}
