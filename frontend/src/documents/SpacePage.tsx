import { useState } from "react";
import type { ReactNode } from "react";
import { Alert, Menu } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { changeDocumentCover, changeDocumentIcon, getDocument, renameDocument } from "../api/documents";
import { deleteSpace } from "../api/spaces";
import { useSpace } from "./useSpace";
import type { SpaceDto } from "../api/spaces";
import { pathAfterSpaceDeleted } from "./spaceNavigation";
import { useCurrentUser } from "../user/currentUser";
import { useMarkDocumentRead } from "../notifications/useMarkDocumentRead";
import { CopyLinkMenuItem } from "./CopyLinkMenuItem";
import { PrintMenuItem } from "./PrintMenuItem";
import { DeleteSpaceModal } from "./DeleteSpaceModal";
import { ExportModal } from "./export/ExportModal";
import { ImportModal } from "./import/ImportModal";
import { HistoryModal } from "./history/HistoryModal";
import { PageView } from "./PageView";
import { PageGate } from "../layout/PageGate";
import { spaceLabel } from "./spaceKind";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

// 프로젝트 화면: 프로젝트 본문 페이지를 노션처럼 바로 편집 (안의 페이지는 본문 /페이지 블록)
export function SpacePage() {
  const spaceId = Number(useParams().spaceId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);

  // 이 팀 프로젝트는 사이드바 목록에서, 다른 팀 프로젝트(공유받은 페이지에서 들어온 경우)는 따로 조회
  const { space, queries: spaceQueries } = useSpace(Number.isInteger(spaceId) ? spaceId : null);
  const homeId = space?.homeDocumentId ?? null;

  const homeQuery = useQuery({
    queryKey: ["document", homeId],
    queryFn: () => getDocument(homeId as number),
    enabled: homeId !== null,
  });
  const home = homeQuery.data;
  // 열어 본 페이지는 수정 알림에서 제외
  useMarkDocumentRead(homeId);

  // 본문 제목 변경은 서버에서 프로젝트 이름에도 반영됨
  const rename = useMutation({
    mutationFn: (next: string) => renameDocument(homeId as number, next),
    onSuccess: (detail) => {
      queryClient.setQueryData(["document", homeId], detail);
      queryClient.invalidateQueries({ queryKey: ["spaces"] });
      queryClient.invalidateQueries({ queryKey: ["search"] });
    },
  });

  // 본문 페이지 아이콘이 곧 프로젝트 아이콘이므로 사이드바 프로젝트 목록도 갱신
  const changeIcon = useMutation({
    mutationFn: (icon: string | null) => changeDocumentIcon(homeId as number, icon),
    onSuccess: (detail) => {
      queryClient.setQueryData(["document", homeId], detail);
      queryClient.invalidateQueries({ queryKey: ["spaces"] });
      queryClient.invalidateQueries({ queryKey: ["search"] });
    },
  });

  // 커버는 메인 화면 프로젝트 카드에도 쓰이므로 프로젝트 목록도 갱신
  const changeCover = useMutation({
    mutationFn: (cover: string | null) => changeDocumentCover(homeId as number, cover),
    onSuccess: (detail) => {
      queryClient.setQueryData(["document", homeId], detail);
      queryClient.invalidateQueries({ queryKey: ["spaces"] });
    },
  });

  // 프로젝트 삭제 후 사이드바 옆 최상위 페이지(없으면 근무 상황표)로 이동, 사이드바·휴지통 목록 갱신
  const remove = useMutation({
    mutationFn: () => deleteSpace(spaceId),
    onSuccess: () => {
      const nextPath = pathAfterSpaceDeleted(queryClient.getQueryData<SpaceDto[]>(["spaces"]), spaceId);
      queryClient.invalidateQueries({ queryKey: ["spaces"] });
      queryClient.invalidateQueries({ queryKey: ["trash"] });
      setConfirmDelete(false);
      navigate(nextPath);
    },
  });

  // 화면 진입 필수 데이터: 프로젝트 목록과 본문 페이지 (받기 전 공통 로딩 표시, 실패는 안내와 다시 시도, layout/PageGate)
  const gateMessage = homeQuery.error ? errorMessage(homeQuery.error, "페이지 본문을 불러오지 못했습니다.") : "정보를 불러오지 못했습니다.";
  const gate = (content: ReactNode) => (
    <PageGate queries={[...spaceQueries, homeQuery]} errorMessage={gateMessage}>{content}</PageGate>
  );
  if (!space) return gate(<Alert color="gray">삭제되었거나 없는 페이지입니다.</Alert>);
  if (!home || !user) return gate(null);

  return gate(
    <>
      <PageView
        doc={home}
        user={user}
        menuItems={
          <>
            <CopyLinkMenuItem path={`/spaces/${spaceId}`} />
            <Menu.Item onClick={() => setExporting(true)}>내보내기</Menu.Item>
            <Menu.Item onClick={() => setImporting(true)}>가져오기</Menu.Item>
            <PrintMenuItem />
            <Menu.Item onClick={() => setShowingHistory(true)}>수정 이력</Menu.Item>
            <Menu.Divider />
            <Menu.Item color="red" onClick={() => setConfirmDelete(true)}>{spaceLabel(space.kind)} 삭제</Menu.Item>
          </>
        }
        onRename={(title) => rename.mutate(title)}
        renameError={
          rename.error ? errorMessage(rename.error, "페이지 이름을 저장하지 못했습니다.")
            : changeIcon.error ? errorMessage(changeIcon.error, "아이콘을 저장하지 못했습니다.")
              : changeCover.error ? errorMessage(changeCover.error, "커버를 저장하지 못했습니다.")
                : null
        }
        onChangeIcon={(icon) => changeIcon.mutate(icon)}
        // 커버는 메인 화면 갤러리 미리보기용이라 프로젝트에만
        onChangeCover={space.kind === "PROJECT" ? (cover) => changeCover.mutate(cover) : undefined}
      />
      <ExportModal opened={exporting} documentId={home.id} title={space.name} icon={space.icon} cover={space.cover} onClose={() => setExporting(false)} />
      {/* 프로젝트 이름·아이콘은 따로 관리해 노션 제목·아이콘으로 바꾸지 않음 */}
      <ImportModal
        opened={importing}
        target={{ spaceId: space.id, documentId: home.id, title: space.name, icon: null, applyTitle: false }}
        onClose={() => setImporting(false)}
      />
      <HistoryModal opened={showingHistory} documentId={home.id} title={space.name} onClose={() => setShowingHistory(false)} />
      <DeleteSpaceModal
        opened={confirmDelete}
        name={space.name}
        kind={space.kind}
        pending={remove.isPending}
        error={remove.error ? errorMessage(remove.error, `${spaceLabel(space.kind)}를 삭제하지 못했습니다.`) : null}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
