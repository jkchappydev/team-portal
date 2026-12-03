import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { markDocumentRead } from "../api/notifications";

export const DOCUMENT_UPDATES_KEY = ["documentUpdates"];
// 종 목록이 다시 불러오는 근무 상황 변경 알림 키
export const WORK_STATUS_NOTICES_KEY = ["notifications", "work-status"];
// 종 목록이 다시 불러오는 주간보고 작성 요청 알림 키 (보고를 제출하면 다시 불러옴)
export const WEEKLY_REPORT_REMINDERS_KEY = ["notifications", "weekly-report"];

// 페이지를 열 때와 떠날 때 확인 처리 (보는 동안 들어온 수정도 알림에 남지 않게 함)
// 탭을 닫거나 새로고침·주소 이동으로 떠나도 요청이 끝까지 가도록 keepalive로 보냄
// (끊기면 확인 시각이 연 시각으로 남아, 보는 동안 바뀐 곳이 다음에 열 때 수정 위치로 표시됨)
export function useMarkDocumentRead(documentId: number | null | undefined): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!documentId) return;
    const mark = (leaving: boolean) => {
      markDocumentRead(documentId, leaving)
        .then(() => queryClient.invalidateQueries({ queryKey: DOCUMENT_UPDATES_KEY }))
        .catch(() => {
          // 삭제된 페이지 등은 알림 확인 처리 생략
        });
    };
    const onPageHide = () => mark(true);
    mark(false);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      mark(true);
    };
  }, [documentId, queryClient]);
}
