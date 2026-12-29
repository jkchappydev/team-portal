import { Box, Group, Skeleton, Stack, Text } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { getMemberWorkStatusHistory, getWorkStatusHistory } from "../api/workStatuses";
import type { WorkStatusHistoryDto, WorkStatusSnapshotDto } from "../api/workStatuses";
import { formatDateTime } from "../documents/format";
import { ToneBadge } from "../members/RankBadge";
import { ACTION_BADGES } from "./actionBadges";
import { formatDateRange } from "./calendar";

// 근무 상황 입력 창의 변경 이력: 수정 창은 해당 근무 상황, 등록 창은 고른 대상자의 최근 이력 (삭제 포함)
export function WorkStatusHistoryPanel({ workStatusId, memberId }: { workStatusId: number | null; memberId: string | null }) {
  // ["workStatuses"] 아래 키라 저장하거나 다른 화면에서 바뀌면 함께 다시 조회됨
  const { data: items, isError } = useQuery({
    queryKey: workStatusId !== null ? ["workStatuses", "history", "item", workStatusId] : ["workStatuses", "history", "member", Number(memberId)],
    queryFn: () => (workStatusId !== null ? getWorkStatusHistory(workStatusId) : getMemberWorkStatusHistory(Number(memberId))),
    enabled: workStatusId !== null || memberId !== null,
  });
  const title = workStatusId !== null ? "변경 이력" : "최근 변경 이력";

  return (
    <Stack component="section" className="ws-history" aria-label={title} gap={8}>
      <Text component="h3" size="sm" fw={500} m={0}>{title}</Text>
      {workStatusId === null && memberId === null ? <Text size="xs" c="dimmed">대상자를 선택해 주세요.</Text>
        : isError ? <Text size="xs" c="dimmed" role="status">변경 이력을 불러오지 못했습니다.</Text>
        : !items ? (
          <Stack gap={6} role="status" aria-label="변경 이력 조회 중">
            <Skeleton height={12} width="70%" animate={false} />
            <Skeleton height={12} animate={false} />
          </Stack>
        ) : items.length === 0 ? <Text size="xs" c="dimmed">변경 이력이 없습니다.</Text>
        : (
          <Box component="ul" className="ws-history-list" tabIndex={0} aria-label={`${title} 목록`}>
            {items.map((item) => <HistoryItem key={item.id} item={item} />)}
          </Box>
        )}
    </Stack>
  );
}

function HistoryItem({ item }: { item: WorkStatusHistoryDto }) {
  const badge = ACTION_BADGES[item.action];
  return (
    <li>
      <Group gap={6} wrap="nowrap">
        <ToneBadge tone={badge.tone} style={{ flexShrink: 0 }}>{badge.label}</ToneBadge>
        <Text size="xs" truncate>{item.actorName ?? "작업자 확인 불가"}</Text>
      </Group>
      {item.action === "UPDATED" ? (
        <>
          <Text size="xs" c="dimmed">변경 전 {describe(item.before)}</Text>
          <Text size="xs">변경 후 {describe(item.after)}</Text>
        </>
      ) : <Text size="xs">{describe(item.after ?? item.before)}</Text>}
      <Text size="xs" c="dimmed">{formatDateTime(item.changedAt)}</Text>
    </li>
  );
}

// 이력 저장을 시작하기 전의 변경은 내용을 알 수 없음
function describe(snapshot: WorkStatusSnapshotDto | null): string {
  return snapshot ? `${snapshot.label} ${formatDateRange(snapshot.startDate, snapshot.endDate)}` : "내용 확인 불가";
}
