import { lazy, Suspense, useState } from "react";
import { Alert, Box, Button, Group, Loader, Modal, ScrollArea, Stack, Text, UnstyledButton } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHistoryVersion, listHistory } from "../../api/history";
import type { HistoryEntryDto } from "../../api/history";
import { showToast } from "../../toast/toastStore";
import { useCurrentUser } from "../../user/currentUser";
import { ToneBadge } from "../../members/RankBadge";
import { restoreVersion, versionToBlocks } from "./versionContent";

// 읽기 전용 편집기 번들은 이력 창을 열 때만 로드
const VersionPreview = lazy(() => import("./VersionPreview"));

interface Props {
  opened: boolean;
  documentId: number;
  title: string;
  onClose: () => void;
}

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");
// 앱 공통 날짜 형식 "12/4(목)" (올해가 아니면 연도 붙임)
function dayLabel(d: Date): string {
  const year = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}년 ` : "";
  return `${year}${d.getMonth() + 1}/${d.getDate()}(${DAYS[d.getDay()]})`;
}
const timeLabel = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// 시점 목록을 날짜별로 묶음 (목록은 이미 최근순)
function byDay(entries: HistoryEntryDto[]): { day: string; entries: HistoryEntryDto[] }[] {
  const groups: { day: string; entries: HistoryEntryDto[] }[] = [];
  for (const entry of entries) {
    const day = dayLabel(new Date(entry.createdAt));
    const last = groups[groups.length - 1];
    if (last?.day === day) last.entries.push(entry);
    else groups.push({ day, entries: [entry] });
  }
  return groups;
}

// 페이지 화면과 사이드바 ⋯ 메뉴에서 함께 쓰는 수정 이력 창 (왼쪽 시점 목록, 오른쪽 그 시점 본문)
export function HistoryModal({ opened, documentId, title, onClose }: Props) {
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  const { data: entries = [], error: listError, isPending: listPending } = useQuery({
    queryKey: ["history", documentId],
    queryFn: () => listHistory(documentId),
    enabled: opened,
  });
  // 고른 시점이 없으면 가장 최근 사본을 보여줌
  const currentId = selectedId ?? entries[0]?.id ?? null;
  const selected = entries.find((e) => e.id === currentId) ?? null;

  const { data: version, error: versionError } = useQuery({
    queryKey: ["history", documentId, currentId],
    queryFn: async () => {
      const detail = await getHistoryVersion(documentId, currentId as number);
      return { ...detail, blocks: await versionToBlocks(detail.contentState) };
    },
    enabled: opened && currentId !== null,
    staleTime: Infinity,
  });

  const close = () => {
    setSelectedId(null);
    setConfirming(false);
    restore.reset();
    onClose();
  };

  const restore = useMutation({
    mutationFn: () => restoreVersion(documentId, user!.id, version!.contentState),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["history", documentId] });
      queryClient.invalidateQueries({ queryKey: ["document", documentId] });
      setConfirming(false);
      close();
      showToast("이 버전으로 되돌렸습니다");
    },
  });

  // 시점 목록: 날짜 머리글 아래 "17:53  수정자" 한 줄
  const list = (
    <Stack gap={4} w={mobile ? "100%" : 240} h={mobile ? 200 : undefined} style={{ flexShrink: 0, minHeight: 0 }}>
      <Text size="xs" c="dimmed" px="xs">10분 간격 자동 저장 · 최근 100개</Text>
      <ScrollArea style={{ flex: 1 }}>
        {byDay(entries).map((group) => (
          <Box key={group.day} component="section" aria-label={group.day}>
            <Text size="xs" c="dimmed" px="xs" pt={10} pb={4}>{group.day}</Text>
            <Stack gap={2}>
              {group.entries.map((entry) => {
                const active = entry.id === currentId;
                return (
                  <UnstyledButton
                    key={entry.id}
                    className="page-row"
                    data-selected={active || undefined}
                    aria-current={active || undefined}
                    px="xs"
                    py={6}
                    style={{ borderRadius: "var(--radius-sm)" }}
                    onClick={() => {
                      setSelectedId(entry.id);
                      setConfirming(false);
                    }}
                  >
                    <Group gap={10} wrap="nowrap">
                      <Text size="sm" fw={active ? 600 : 400} style={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                        {timeLabel(new Date(entry.createdAt))}
                      </Text>
                      <Text size="sm" c="dimmed" truncate style={{ flex: 1, minWidth: 0 }}>{entry.createdByName ?? "수정자 기록 없음"}</Text>
                      {entry.reason === "BEFORE_RESTORE" && <ToneBadge tone="gray" style={{ flexShrink: 0 }}>되돌리기 전</ToneBadge>}
                    </Group>
                  </UnstyledButton>
                );
              })}
            </Stack>
          </Box>
        ))}
      </ScrollArea>
    </Stack>
  );

  return (
    <Modal opened={opened} onClose={close} title={`수정 이력 · ${title}`} size="80rem" centered fullScreen={mobile}>
      {listError && <Alert color="red">수정 이력을 불러오지 못했습니다.</Alert>}
      {listPending && opened && <Loader size="sm" />}
      {!listPending && !listError && entries.length === 0 && (
        <Text size="sm" c="dimmed" py="md">
          저장된 버전이 없습니다. 본문을 수정하면 10분 간격으로 자동 저장됩니다.
        </Text>
      )}
      {entries.length > 0 && (
        // 넓은 화면은 목록 | 본문, 좁은 화면은 목록(높이 제한) 위·본문 아래
        <Box style={{ display: "flex", flexDirection: mobile ? "column" : "row", gap: "var(--mantine-spacing-md)", height: mobile ? "calc(100dvh - 90px)" : "70vh" }}>
          {list}
          <Stack gap="xs" style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            <Group justify="space-between" wrap="wrap" gap="xs" mih={30}>
              {selected ? (
                <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                  <Text size="sm" fw={600} style={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                    {dayLabel(new Date(selected.createdAt))} {timeLabel(new Date(selected.createdAt))}
                  </Text>
                  <Text size="sm" c="dimmed" truncate>{selected.createdByName ?? "수정자 기록 없음"} · 읽기 전용</Text>
                </Group>
              ) : <span />}
              {confirming ? (
                <Group gap="xs" wrap="nowrap">
                  <Text size="sm">현재 본문을 이 버전으로 되돌리시겠습니까?</Text>
                  <Button size="xs" variant="default" onClick={() => setConfirming(false)}>취소</Button>
                  <Button size="xs" loading={restore.isPending} onClick={() => restore.mutate()}>되돌리기</Button>
                </Group>
              ) : (
                // 평소엔 회색 테두리 버튼, 확인 단계의 되돌리기만 채운 버튼
                <Button size="xs" variant="default" disabled={!version || !user} onClick={() => setConfirming(true)}>
                  이 버전으로 되돌리기
                </Button>
              )}
            </Group>
            {confirming && (
              <Text size="xs" c="dimmed">현재 본문은 "되돌리기 전" 이력으로 남아 다시 되돌릴 수 있습니다.</Text>
            )}
            {restore.error && <Alert color="red">{restore.error instanceof Error ? restore.error.message : "되돌리지 못했습니다."}</Alert>}
            {versionError && <Alert color="red">이 시점 본문을 불러오지 못했습니다.</Alert>}
            <ScrollArea style={{ flex: 1, border: "1px solid var(--mantine-color-default-border)", borderRadius: "var(--radius-md)" }}>
              <Box py="md" px="xs">
                {version ? (
                  <Suspense fallback={<Loader size="sm" />}>
                    <VersionPreview key={version.id} blocks={version.blocks} />
                  </Suspense>
                ) : !versionError && <Loader size="sm" m="md" />}
              </Box>
            </ScrollArea>
          </Stack>
        </Box>
      )}
    </Modal>
  );
}
