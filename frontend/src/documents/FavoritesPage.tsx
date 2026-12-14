import { useRef, useState } from "react";
import type { DragEvent } from "react";
import { Alert, Box, Group, Paper, Stack, Text, UnstyledButton } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ApiError } from "../api/client";
import { FAVORITES_KEY, favoritePath, listFavorites, moveFavorite } from "../api/favorites";
import type { FavoriteDto } from "../api/favorites";
import { FavoriteButton } from "./FavoriteButton";
import { dropSlotAt, moveIndexOf } from "./dropSlot";
import { PageIcon } from "./PageIconView";
import { listSpaces } from "../api/spaces";
import { useReorderAnimation } from "../layout/reorderAnimation";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { PageGate } from "../layout/PageGate";



const DRAG_TYPE = "application/x-portal-favorite";

// 즐겨찾기한 페이지 목록 (흰 면 위 줄, 줄을 끌어서 순서 변경, 오른쪽 별로 제거)
export function FavoritesPage() {
  const queryClient = useQueryClient();
  // 화면 진입 필수 데이터: 즐겨찾기 목록 (받기 전 공통 로딩 표시, layout/PageGate)
  const favoritesQuery = useQuery({ queryKey: FAVORITES_KEY, queryFn: listFavorites });
  const { data: favorites = [], error } = favoritesQuery;
  // 프로젝트 본문 즐겨찾기만 폴더 아이콘 (최상위 페이지 본문은 페이지 아이콘)
  const { data: spaces = [] } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  const projectIds = new Set(spaces.filter((space) => space.kind === "PROJECT").map((space) => space.id));
  // 끌고 있는 즐겨찾기와 가로선을 그을 줄 사이 위치 (0 = 맨 앞, favorites.length = 맨 뒤)
  const draggingId = useRef<number | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // 순서를 바꾸면 줄들이 새 위치로 미끄러지게 (사이드바·하위 페이지 목록과 같은 효과)
  useReorderAnimation(listRef);

  // 놓자마자 화면 순서를 바꾸고, 서버가 돌려준 목록으로 맞춤 (실패하면 다시 불러옴)
  const reorder = useMutation({
    mutationFn: ({ id, index }: { id: number; index: number }) => moveFavorite(id, index),
    onMutate: ({ id, index }) => {
      queryClient.setQueryData<FavoriteDto[]>(FAVORITES_KEY, (list = []) => {
        const moving = list.find((f) => f.documentId === id);
        if (!moving) return list;
        const rest = list.filter((f) => f.documentId !== id);
        return [...rest.slice(0, index), moving, ...rest.slice(index)];
      });
    },
    onSuccess: (list) => queryClient.setQueryData(FAVORITES_KEY, list),
    onError: () => queryClient.invalidateQueries({ queryKey: FAVORITES_KEY }),
  });

  // 줄 위에 정확히 올리지 않아도 목록 영역 어디서든 가장 가까운 줄 사이를 고름
  const slotOf = (e: DragEvent<HTMLElement>): number => {
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>(".child-page-row") ?? []);
    return dropSlotAt(e.clientY, rows.map((row) => row.getBoundingClientRect()));
  };

  const dropAt = (slot: number) => {
    const draggedId = draggingId.current;
    draggingId.current = null;
    setDropSlot(null);
    if (draggedId === null) return;
    const index = moveIndexOf(slot, favorites.findIndex((f) => f.documentId === draggedId));
    if (index === null) return;
    reorder.mutate({ id: draggedId, index });
  };

  // 줄 사이 위치를 그 아래 줄의 위쪽 가로선(맨 뒤는 마지막 줄의 아래쪽 가로선)으로 표시
  const dropPositionOf = (rowIndex: number) => {
    if (dropSlot === rowIndex) return "before";
    if (dropSlot === favorites.length && rowIndex === favorites.length - 1) return "after";
    return undefined;
  };

  // 줄 옆 옅은 위치: 프로젝트 본문은 제목이 곧 프로젝트 이름이라 비우고, 하위 페이지는 속한 프로젝트·페이지 이름
  const locationOf = (favorite: FavoriteDto) => (favorite.home ? null : spaces.find((space) => space.id === favorite.spaceId)?.name ?? null);

  return (
    <PageGate queries={[favoritesQuery]} errorMessage="즐겨찾기를 불러오지 못했습니다.">
    {/* 공유 보관함과 같은 머리(제목 + 옅은 개수), 목록은 흰 면 위 줄 */}
    <Stack maw={PAGE_MAX_WIDTH} gap="md">
      <PageHeader>
        <Group gap="xs">
          <PageTitle>즐겨찾기</PageTitle>
          {favorites.length > 0 && <Text size="sm" c="dimmed">{favorites.length}개</Text>}
        </Group>
        {favorites.length > 1 && <Text size="xs" c="dimmed" visibleFrom="sm">드래그하여 순서를 변경할 수 있습니다.</Text>}
      </PageHeader>
      {error && <Alert color="red">즐겨찾기를 불러오지 못했습니다.</Alert>}
      {reorder.error && (
        <Alert color="red">{reorder.error instanceof ApiError ? reorder.error.message : "순서를 바꾸지 못했습니다."}</Alert>
      )}
      {!error && favorites.length === 0 ? (
        <Paper withBorder radius="md" px="md" py="xl">
          <Text size="sm" c="dimmed" ta="center">즐겨찾기한 페이지가 없습니다.</Text>
        </Paper>
      ) : favorites.length > 0 && (
        // 줄을 끌어서 순서 변경, 오른쪽 별로 즐겨찾기에서 제거 (페이지 머리의 별과 같은 버튼)
        <Paper withBorder radius="md" p={6} className="favorites-list">
          <Box
            ref={listRef}
            onDragOver={(e: DragEvent<HTMLDivElement>) => {
              if (draggingId.current === null) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setDropSlot(slotOf(e));
            }}
            onDragLeave={(e: DragEvent<HTMLDivElement>) => {
              // 목록 안의 다른 요소로 옮겨 갈 때는 가로선 유지
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSlot(null);
            }}
            onDrop={(e: DragEvent<HTMLDivElement>) => {
              if (draggingId.current === null) return;
              e.preventDefault();
              dropAt(slotOf(e));
            }}
          >
            {favorites.map((favorite, rowIndex) => {
              const location = locationOf(favorite);
              return (
                <Box
                  key={favorite.documentId}
                  className="page-row child-page-row"
                  data-testid={`favorite-row-${favorite.documentId}`}
                  data-drop-position={dropPositionOf(rowIndex)}
                  data-flip-id={`favorite-${favorite.documentId}`}
                  // 손잡이 없이 줄 어디를 잡아도 끌어서 순서 변경 (링크는 끌리지 않게 두고 줄이 끌림)
                  draggable
                  onDragStart={(e: DragEvent<HTMLDivElement>) => {
                    // 브라우저가 링크 주소를 자동으로 싣지 않게 비움
                    e.dataTransfer.clearData();
                    e.dataTransfer.setData(DRAG_TYPE, String(favorite.documentId));
                    e.dataTransfer.effectAllowed = "move";
                    draggingId.current = favorite.documentId;
                  }}
                  onDragEnd={() => {
                    draggingId.current = null;
                    setDropSlot(null);
                  }}
                >
                  <UnstyledButton component={Link} to={favoritePath(favorite)} className="favorite-row-link" draggable={false}>
                    <Text size="sm" truncate style={{ minWidth: 0 }}>
                      <PageIcon icon={favorite.icon} project={favorite.home && projectIds.has(favorite.spaceId)} />{" "}<span>{favorite.title}</span>
                    </Text>
                    {location && <Text size="xs" c="dimmed" truncate style={{ flexShrink: 1, minWidth: 0 }}>{location}</Text>}
                  </UnstyledButton>
                  <Box className="favorite-row-star"><FavoriteButton documentId={favorite.documentId} /></Box>
                </Box>
              );
            })}
          </Box>
        </Paper>
      )}
    </Stack>
    </PageGate>
  );
}
