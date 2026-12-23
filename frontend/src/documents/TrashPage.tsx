import {
  ActionIcon, Alert, Box, Button, Checkbox, Group, Modal, Paper, SegmentedControl, Stack, Table, Text, TextInput,
  Tooltip, UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { ApiError } from "../api/client";
import { getTrash, purgeTrashItem, restoreDocument } from "../api/documents";
import { attachPageBlock } from "./editor/pageBlockSync";
import type { TrashItemDto } from "../api/documents";
import { restoreSpace } from "../api/spaces";
import { FORMS_KEY, restoreForm } from "../api/forms";
import { FileKindIcon } from "../forms/FileKindIcon";
import { RestoreIcon, TrashIcon } from "../layout/SidebarIcons";
import { ChevronLineIcon, SearchLineIcon } from "./DefaultIcons";
import { formatDateTime } from "./format";
import { PageIcon } from "./PageIconView";
import { useLastValue } from "../layout/useLastValue";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { PageGate } from "../layout/PageGate";

// 하위 페이지 한 단계당 들여쓰기 폭
const INDENT = 20;

// 표 최소 폭 (좁은 화면에서는 가로 스크롤)
const TABLE_MIN_WIDTH = 940;

const DAY_MS = 24 * 60 * 60 * 1000;

// 자동 영구 삭제까지 남은 기간 (하루가 안 남으면 "1일 미만")
function remainingTime(purgeAt: string): string {
  const days = Math.floor((new Date(purgeAt).getTime() - Date.now()) / DAY_MS);
  return days < 1 ? "1일 미만" : `${days}일`;
}

// 복원 대상 (하위 페이지는 페이지 복원 API로 위치만 옮김, form은 공유 보관함 파일)
interface RestoreTarget {
  kind: TrashItemDto["kind"];
  id: number;
}

// 종류 필터: 프로젝트, 페이지(최상위·하위 모두), 공유 보관함 파일
type TrashFilter = "all" | "project" | "page" | "file";

const FILTER_LABELS: Record<TrashFilter, string> = { all: "전체", project: "프로젝트", page: "페이지", file: "파일" };

function groupOf(item: TrashItemDto): Exclude<TrashFilter, "all"> {
  if (item.kind === "form") return "file";
  if (item.kind === "space" && item.spaceKind === "PROJECT") return "project";
  return "page";
}

function keyOf(item: TrashItemDto): string {
  return `${item.kind}-${item.id}`;
}

// 이름이나 함께 숨겨진 하위 페이지 제목에 검색어가 들어 있는지
function matchesQuery(item: TrashItemDto, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return item.name.toLowerCase().includes(q) || item.children.some((child) => child.title.toLowerCase().includes(q));
}

// 종류별 복원 API
function restoreItem(target: RestoreTarget): Promise<void> {
  if (target.kind === "space") return restoreSpace(target.id);
  if (target.kind === "form") return restoreForm(target.id);
  // 페이지는 복원한 뒤 상위 본문에 페이지 블록을 다시 붙임 (붙이지 못해도 복원은 성공으로 봄)
  return restoreDocument(target.id).then(() => attachPageBlock(target.id).catch((error: unknown) => {
    console.warn("복원한 페이지를 상위 본문에 다시 붙이지 못했습니다.", error);
  }));
}

// 여러 항목을 하나씩 차례로 처리 (실패하면 거기서 멈추고 오류 전달)
async function runInOrder(items: TrashItemDto[], action: (item: TrashItemDto) => Promise<void>): Promise<void> {
  for (const item of items) {
    await action(item);
  }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

// 원래 상위 페이지가 휴지통에 있어 원래 자리가 아닌 곳으로 복원되는 페이지
interface Relocation {
  name: string;
  parent: string;
  location: string;
}

// 선택 복원 순서: 함께 고른 휴지통 속 상위 페이지를 먼저 복원해야 하위가 원래 자리로 돌아감
// relocations: 상위를 함께 고르지 않아 다른 자리로 복원될 페이지
function planRestoreMany(items: TrashItemDto[]): { ordered: TrashItemDto[]; relocations: Relocation[] } {
  const selectedDocIds = new Set(items.filter((item) => item.kind === "document").map((item) => item.id));
  const followsParent = (item: TrashItemDto) => item.trashedParentId != null && selectedDocIds.has(item.trashedParentId);
  const ordered = [...items.filter((item) => !followsParent(item)), ...items.filter(followsParent)];
  const relocations = items
    .filter((item) => item.trashedParent && !followsParent(item))
    .map((item) => ({ name: item.name, parent: item.trashedParent as string, location: item.location }));
  return { ordered, relocations };
}

interface RestoreConfirmProps {
  relocations: Relocation[] | null;
  onClose: () => void;
  onConfirm: () => void;
}

// 원래 자리가 아닌 곳으로 복원될 때 어디로 들어가는지 확인 받는 창
function RestoreConfirmModal({ relocations, onClose, onConfirm }: RestoreConfirmProps) {
  // 닫히는 동안에도 문구를 유지
  const shown = useLastValue(relocations) ?? [];
  const [single] = shown;
  return (
    <Modal opened={relocations !== null} onClose={onClose} title="복원 위치 안내" centered>
      <Stack>
        {shown.length === 1 ? (
          <Text size="sm">
            "{single.name}" 페이지는 원래 상위 페이지({single.parent})가 휴지통에 있어 "{single.location}" 아래로 복원됩니다.
          </Text>
        ) : (
          <Stack gap={6}>
            <Text size="sm">다음 페이지는 원래 상위 페이지가 휴지통에 있어 원래 자리가 아닌 곳으로 복원됩니다.</Text>
            {shown.map((relocation) => (
              <Text key={`${relocation.name}-${relocation.location}`} size="sm" c="dimmed">
                "{relocation.name}" → "{relocation.location}" 아래
              </Text>
            ))}
          </Stack>
        )}
        <Text size="xs" c="dimmed">나중에 상위 페이지를 복원해도 이 페이지는 그 아래로 돌아가지 않습니다.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>취소</Button>
          <Button onClick={onConfirm} data-autofocus>복원</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

// 항목 아이콘: 칸 폭을 고정해 아이콘 크기가 달라도 이름이 한 줄에서 시작
// 공유 보관함 파일은 보관함 목록과 같은 파일 종류 아이콘
function ItemIcon({ item }: { item: TrashItemDto }) {
  return (
    <span className="trash-item-icon" data-file={item.kind === "form" || undefined}>
      {item.kind === "form" ? <FileKindIcon fileName={item.name} /> : <PageIcon icon={item.icon} project={item.spaceKind === "PROJECT"} />}
    </span>
  );
}

// 하위 페이지 펼침: 이름 뒤 "하위 N ›" 글자 버튼 (이름 앞에 화살표 칸을 두면 하위가 없는 줄도 그 폭만큼 밀려 이름이 머리글과 어긋남)
function ExpandToggle({ item, expanded, onToggle }: { item: TrashItemDto; expanded: boolean; onToggle: () => void }) {
  if (item.children.length === 0) return null;
  return (
    <UnstyledButton
      className="trash-children-toggle"
      aria-label={`${item.name} 하위 페이지 ${expanded ? "접기" : "펼치기"}`}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      하위 {item.children.length}
      <span style={{ display: "inline-flex", transition: "transform 150ms", transform: expanded ? "rotate(90deg)" : undefined }}>
        <ChevronLineIcon direction="right" size={12} />
      </span>
    </UnstyledButton>
  );
}

// 줄 동작: 복원은 되돌리기 아이콘, 영구 삭제는 빨간 휴지통 아이콘 (둘 다 마우스를 올리면 원형 바탕과 이름 툴팁)
function RowActions({ item, busy, restoring, onRestore, onPurge }: {
  item: TrashItemDto;
  busy: boolean;
  restoring: boolean;
  onRestore: TrashRowProps["onRestore"];
  onPurge: TrashRowProps["onPurge"];
}) {
  return (
    <Group gap={4} justify="flex-end" wrap="nowrap">
      <Tooltip label="복원" withArrow openDelay={300}>
        <ActionIcon
          className="trash-restore"
          variant="subtle"
          color="gray"
          disabled={busy}
          loading={restoring}
          aria-label={`${item.name} 복원`}
          onClick={() => onRestore(
            { kind: item.kind, id: item.id },
            item.trashedParent ? { name: item.name, parent: item.trashedParent, location: item.location } : undefined,
          )}
        >
          <RestoreIcon />
        </ActionIcon>
      </Tooltip>
      <Tooltip label="영구 삭제" withArrow openDelay={300}>
        <ActionIcon className="trash-purge" variant="subtle" color="gray" disabled={busy}
          aria-label={`${item.name} 영구 삭제`} onClick={() => onPurge(item)}>
          <TrashIcon />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}

// 하위 페이지 한 개만 꺼내 복원 (삭제된 프로젝트 안의 페이지는 프로젝트 복원이 먼저)
function ChildRestoreButton({ item, child, busy, restoring, onRestore }: {
  item: TrashItemDto;
  child: TrashItemDto["children"][number];
  busy: boolean;
  restoring: boolean;
  onRestore: TrashRowProps["onRestore"];
}) {
  const blocked = item.kind === "space";
  return (
    <Tooltip
      label={blocked ? "상위 프로젝트를 먼저 복원해 주세요." : "이 페이지만 꺼내 가장 가까운 상위 페이지 아래로 복원"}
      withArrow
      openDelay={300}
    >
      {/* 비활성 버튼에도 툴팁이 뜨도록 감싸기 */}
      <span>
        <Button
          size="compact-xs"
          variant="default"
          fw={400}
          aria-label={`${child.title} 복원`}
          disabled={blocked || busy}
          loading={restoring}
          onClick={() => onRestore(
            { kind: "document", id: child.id },
            { name: child.title, parent: item.name, location: item.location },
          )}
        >
          이 페이지만 복원
        </Button>
      </span>
    </Tooltip>
  );
}

interface TrashRowProps {
  item: TrashItemDto;
  checked: boolean;
  expanded: boolean;
  busy: boolean;
  pending: RestoreTarget | undefined;
  onToggleCheck: () => void;
  onToggleExpand: () => void;
  // 원래 상위가 휴지통에 있어 다른 자리로 복원되면 그 안내를 함께 넘김
  onRestore: (target: RestoreTarget, relocation?: Relocation) => void;
  onPurge: (item: TrashItemDto) => void;
}

// 삭제된 항목 한 줄과 펼쳤을 때 그 아래 함께 숨겨진 하위 페이지들
// 하위만 복원하면 가장 가까운 살아 있는 상위 페이지 아래로 옮겨짐 (그 하위도 함께)
function TrashRow({ item, checked, expanded, busy, pending, onToggleCheck, onToggleExpand, onRestore, onPurge }: TrashRowProps) {
  const isPending = (kind: RestoreTarget["kind"], id: number) => pending?.kind === kind && pending.id === id;
  const group = groupOf(item);
  return (
    <>
      <Table.Tr data-checked={checked || undefined}>
        <Table.Td>
          <Checkbox size="xs" aria-label={`${item.name} 선택`} checked={checked} onChange={onToggleCheck} />
        </Table.Td>
        <Table.Td>
          <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
            <ItemIcon item={item} />
            <Text size="sm" truncate>{item.name}</Text>
            <ExpandToggle item={item} expanded={expanded} onToggle={onToggleExpand} />
          </Group>
        </Table.Td>
        <Table.Td><Text size="sm" c="dimmed">{FILTER_LABELS[group]}</Text></Table.Td>
        <Table.Td><Text size="sm" c="dimmed" truncate maw={220}>{item.location}</Text></Table.Td>
        <Table.Td><Text size="sm" c="dimmed" style={{ fontVariantNumeric: "tabular-nums" }}>{formatDateTime(item.deletedAt)}</Text></Table.Td>
        <Table.Td><Text size="sm" c="dimmed" style={{ fontVariantNumeric: "tabular-nums" }}>{remainingTime(item.purgeAt)}</Text></Table.Td>
        <Table.Td>
          <RowActions item={item} busy={busy} restoring={isPending(item.kind, item.id)} onRestore={onRestore} onPurge={onPurge} />
        </Table.Td>
      </Table.Tr>
      {expanded && item.children.map((child) => (
        <Table.Tr key={child.id} data-testid={`trash-child-${child.id}`} data-depth={child.depth} bg="var(--sheet-band-bg)">
          <Table.Td />
          <Table.Td colSpan={5}>
            <Group gap={6} wrap="nowrap" pl={24 + (child.depth - 1) * INDENT} style={{ minWidth: 0 }}>
              <span className="trash-item-icon"><PageIcon icon={child.icon} /></span>
              <Text size="sm" c="dimmed" truncate>{child.title}</Text>
            </Group>
          </Table.Td>
          <Table.Td>
            <Group justify="flex-end">
              <ChildRestoreButton item={item} child={child} busy={busy} restoring={isPending("document", child.id)} onRestore={onRestore} />
            </Group>
          </Table.Td>
        </Table.Tr>
      ))}
    </>
  );
}

// 좁은 화면 한 줄: 표 대신 두 줄 (위 이름, 아래 삭제 일시 · 남은 기간 · 원래 위치), 오른쪽에 복원·영구 삭제
function TrashCompactRow({ item, checked, expanded, busy, pending, onToggleCheck, onToggleExpand, onRestore, onPurge }: TrashRowProps) {
  const isPending = (kind: RestoreTarget["kind"], id: number) => pending?.kind === kind && pending.id === id;
  return (
    <Box component="li" className="trash-compact-row" data-checked={checked || undefined}>
      <Group gap={8} wrap="nowrap" align="center">
        <Checkbox size="xs" aria-label={`${item.name} 선택`} checked={checked} onChange={onToggleCheck} />
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
            <ItemIcon item={item} />
            <Text size="sm" truncate>{item.name}</Text>
            <ExpandToggle item={item} expanded={expanded} onToggle={onToggleExpand} />
          </Group>
          {/* 아래 줄은 이름과 같은 선에서 시작 (아이콘 칸 18 + 간격 6), 종류는 아이콘으로 보여 생략하고 잘리지 않게 일시를 앞에 */}
          <Text size="xs" c="dimmed" truncate pl={24} style={{ fontVariantNumeric: "tabular-nums" }}>
            {formatDateTime(item.deletedAt)} · {remainingTime(item.purgeAt)} 남음 · {item.location}
          </Text>
        </Box>
        <RowActions item={item} busy={busy} restoring={isPending(item.kind, item.id)} onRestore={onRestore} onPurge={onPurge} />
      </Group>
      {expanded && item.children.length > 0 && (
        <Stack component="ul" gap={6} mt={8} p={0} style={{ listStyle: "none" }}>
          {item.children.map((child) => (
            <Group component="li" key={child.id} data-testid={`trash-child-${child.id}`} gap={6} wrap="nowrap"
              pl={48 + (child.depth - 1) * INDENT}>
              <span className="trash-item-icon"><PageIcon icon={child.icon} /></span>
              <Text size="sm" c="dimmed" truncate style={{ flex: 1, minWidth: 0 }}>{child.title}</Text>
              <ChildRestoreButton item={item} child={child} busy={busy} restoring={isPending("document", child.id)} onRestore={onRestore} />
            </Group>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// 영구 삭제 확인 대상: 한 항목, 선택한 여러 항목, 휴지통 전체
interface PurgeRequest {
  items: TrashItemDto[];
  emptyAll: boolean;
}

interface PurgeModalProps {
  request: PurgeRequest | null;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

const PURGE_WARNING = "하위 페이지, 수정 이력, 첨부 파일과 이미지까지 모두 지워지며 되돌릴 수 없습니다.";

function purgeMessage(request: PurgeRequest | null): string {
  if (!request || request.items.length === 0) return "";
  if (request.emptyAll) return `휴지통의 항목 ${request.items.length}개를 모두 영구 삭제하시겠습니까? ${PURGE_WARNING}`;
  if (request.items.length > 1) return `선택한 항목 ${request.items.length}개를 영구 삭제하시겠습니까? ${PURGE_WARNING}`;
  const [item] = request.items;
  return item.kind === "form"
    ? `"${item.name}" 파일을 영구 삭제하시겠습니까? 파일이 완전히 지워지며 되돌릴 수 없습니다.`
    : `"${item.name}" 페이지를 영구 삭제하시겠습니까? ${PURGE_WARNING}`;
}

// 영구 삭제 확인 창 (하위 페이지와 첨부 파일까지 지워져 되돌릴 수 없음을 안내)
function PurgeModal({ request, pending, error, onClose, onConfirm }: PurgeModalProps) {
  // 닫히는 동안에도 문구를 유지
  const shown = useLastValue(request);
  return (
    <Modal opened={request !== null} onClose={onClose} title={shown?.emptyAll ? "휴지통 비우기" : "영구 삭제"} centered>
      <Stack>
        <Text size="sm">{purgeMessage(shown)}</Text>
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>취소</Button>
          {/* 다른 삭제 확인 창과 같이 영구 삭제 버튼에 포커스를 두어 Enter로 확정 */}
          <Button variant="default" className="danger-button" loading={pending} onClick={onConfirm} data-autofocus>영구 삭제</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function TrashPage() {
  const queryClient = useQueryClient();
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  // 화면 진입 필수 데이터: 휴지통 목록 (받기 전 공통 로딩 표시, layout/PageGate)
  const trashQuery = useQuery({ queryKey: ["trash"], queryFn: getTrash });
  const { data, error } = trashQuery;
  const [filter, setFilter] = useState<TrashFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [purgeRequest, setPurgeRequest] = useState<PurgeRequest | null>(null);
  // 다른 자리로 복원되는 경우 확인 창 문구와 확인 시 할 복원
  const [restoreConfirm, setRestoreConfirm] = useState<{ relocations: Relocation[]; run: () => void } | null>(null);

  // 휴지통·사이드바·문서 목록·검색 결과 갱신
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["trash"] });
    queryClient.invalidateQueries({ queryKey: ["spaces"] });
    queryClient.invalidateQueries({ queryKey: ["documents"] });
    queryClient.invalidateQueries({ queryKey: ["search"] });
    queryClient.invalidateQueries({ queryKey: FORMS_KEY });
  };

  const restore = useMutation({
    mutationFn: restoreItem,
    onSuccess: refresh,
  });
  // 선택한 항목 복원 (중간에 실패해도 이미 복원한 항목이 보이도록 항상 갱신)
  const restoreMany = useMutation({
    mutationFn: (items: TrashItemDto[]) => runInOrder(items, (item) => restoreItem({ kind: item.kind, id: item.id })),
    onSuccess: () => setSelected(new Set()),
    onSettled: refresh,
  });
  const purge = useMutation({
    mutationFn: (request: PurgeRequest) => runInOrder(request.items, (item) => purgeTrashItem(item.kind, item.id)),
    onSuccess: () => {
      setPurgeRequest(null);
      setSelected(new Set());
    },
    onSettled: refresh,
  });

  const pending = restore.isPending ? restore.variables : undefined;
  const busy = restoreMany.isPending || purge.isPending;
  const items = data?.items ?? [];
  const trimmedQuery = query.trim();
  const visible = items.filter((item) => (filter === "all" || groupOf(item) === filter) && matchesQuery(item, trimmedQuery));
  // 지금 보이는 항목 중 선택한 것만 일괄 작업 대상
  const selectedItems = visible.filter((item) => selected.has(keyOf(item)));
  const allChecked = visible.length > 0 && selectedItems.length === visible.length;
  const counts: Record<TrashFilter, number> = {
    all: items.length,
    project: items.filter((item) => groupOf(item) === "project").length,
    page: items.filter((item) => groupOf(item) === "page").length,
    file: items.filter((item) => groupOf(item) === "file").length,
  };

  const toggleIn = (setter: typeof setSelected, key: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      visible.forEach((item) => (allChecked ? next.delete(keyOf(item)) : next.add(keyOf(item))));
      return next;
    });
  };

  const openPurge = (request: PurgeRequest) => {
    purge.reset();
    setPurgeRequest(request);
  };

  // 원래 자리로 돌아가면 바로 복원, 다른 자리로 가면 위치를 알리고 확인 후 복원
  const requestRestore = (target: RestoreTarget, relocation?: Relocation) => {
    if (!relocation) {
      restore.mutate(target);
      return;
    }
    setRestoreConfirm({ relocations: [relocation], run: () => restore.mutate(target) });
  };

  const requestRestoreMany = () => {
    const { ordered, relocations } = planRestoreMany(selectedItems);
    if (relocations.length === 0) {
      restoreMany.mutate(ordered);
      return;
    }
    setRestoreConfirm({ relocations, run: () => restoreMany.mutate(ordered) });
  };

  const actionError = restore.error ?? restoreMany.error;

  // 표 줄과 좁은 화면 줄이 같이 쓰는 값
  const rowProps = (item: TrashItemDto): TrashRowProps => {
    const key = keyOf(item);
    // 하위 페이지 제목으로 찾았으면 펼쳐서 보여줌
    const childMatched = trimmedQuery !== "" && !item.name.toLowerCase().includes(trimmedQuery.toLowerCase());
    return {
      item,
      checked: selected.has(key),
      expanded: expanded.has(key) || childMatched,
      busy,
      pending,
      onToggleCheck: () => toggleIn(setSelected, key),
      onToggleExpand: () => toggleIn(setExpanded, key),
      onRestore: requestRestore,
      onPurge: (target) => openPurge({ items: [target], emptyAll: false }),
    };
  };

  return (
    <PageGate queries={[trashQuery]} errorMessage="휴지통을 불러오지 못했습니다.">
    {/* 넓은 화면에서 비우기 버튼·검색 칸이 표와 함께 화면 오른쪽 끝까지 밀려나지 않게 공유 보관함·외부 연락처와 같은 최대 폭 */}
    <Box maw={PAGE_MAX_WIDTH}>
      <PageHeader mb={4}>
        <PageTitle>휴지통</PageTitle>
        <Button
          className="trash-purge"
          variant="default"
          fw={400}
          leftSection={<TrashIcon />}
          disabled={items.length === 0 || busy}
          onClick={() => openPurge({ items, emptyAll: true })}
        >
          휴지통 비우기
        </Button>
      </PageHeader>
      <Text size="sm" c="dimmed" mb="md">삭제 후 30일이 지나면 자동으로 영구 삭제됩니다.</Text>
      {error && <Alert color="red" mb="sm">휴지통을 불러오지 못했습니다.</Alert>}
      {actionError && <Alert color="red" mb="sm">{errorMessage(actionError, "복원하지 못했습니다.")}</Alert>}
      <Group justify="space-between" mb="sm" gap="sm">
        <SegmentedControl
          size="sm"
          aria-label="종류 필터"
          value={filter}
          onChange={(value) => setFilter(value as TrashFilter)}
          data={(Object.keys(FILTER_LABELS) as TrashFilter[]).map((value) => ({
            value,
            label: `${FILTER_LABELS[value]} ${counts[value]}`,
          }))}
        />
        <Group gap="xs" wrap="wrap">
          {/* 선택 해제는 체크박스로, 선택이 있을 때만 일괄 작업을 검색 칸 옆에 보임 */}
          {selectedItems.length > 0 && (
            <>
              <Text size="sm" c="dimmed" style={{ fontVariantNumeric: "tabular-nums" }}>{selectedItems.length}개 선택됨</Text>
              {/* 여러 항목에 한 번에 적용되는 동작이라 아이콘 대신 글자 버튼 */}
              <Group gap={4} wrap="nowrap">
                <Button size="compact-sm" variant="default" fw={400} loading={restoreMany.isPending} disabled={purge.isPending}
                  onClick={requestRestoreMany}>
                  선택 복원
                </Button>
                <Button className="trash-purge" size="compact-sm" variant="subtle" color="gray" fw={400} disabled={busy}
                  onClick={() => openPurge({ items: selectedItems, emptyAll: false })}>
                  선택 영구 삭제
                </Button>
              </Group>
            </>
          )}
          <TextInput
            aria-label="휴지통 검색"
            placeholder="이름으로 찾기"
            leftSection={<SearchLineIcon size={16} />}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            w={280}
            maw="100%"
          />
        </Group>
      </Group>
      <Paper withBorder radius="md" style={{ overflow: "hidden" }}>
        {items.length === 0 ? (
          <Text size="sm" c="dimmed" p="md">휴지통이 비어 있습니다.</Text>
        ) : visible.length === 0 ? (
          <Text size="sm" c="dimmed" p="md">검색 결과가 없습니다.</Text>
        ) : mobile ? (
          // 좁은 화면: 표를 가로로 밀지 않고 두 줄 목록으로
          <Box component="ul" m={0} p={0} style={{ listStyle: "none" }} aria-label="휴지통 항목">
            <Group component="li" gap={8} px={12} py={8} className="trash-compact-head">
              <Checkbox size="xs" aria-label="전체 선택" checked={allChecked} onChange={toggleAll} />
              <Text size="xs" c="dimmed">전체 선택</Text>
            </Group>
            {visible.map((item) => <TrashCompactRow key={keyOf(item)} {...rowProps(item)} />)}
          </Box>
        ) : (
          <Table.ScrollContainer minWidth={TABLE_MIN_WIDTH} type="native">
            <Table className="trash-table" verticalSpacing={8} highlightOnHover style={{ tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 40 }} />
                <col />
                <col style={{ width: 84 }} />
                <col style={{ width: 220 }} />
                <col style={{ width: 140 }} />
                <col style={{ width: 84 }} />
                <col style={{ width: 112 }} />
              </colgroup>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>
                    <Checkbox
                      size="xs"
                      aria-label="전체 선택"
                      checked={allChecked}
                      onChange={toggleAll}
                    />
                  </Table.Th>
                  <Table.Th>이름</Table.Th>
                  <Table.Th>종류</Table.Th>
                  <Table.Th>원래 위치</Table.Th>
                  <Table.Th>삭제 일시</Table.Th>
                  <Table.Th>남은 기간</Table.Th>
                  <Table.Th aria-label="관리" />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {visible.map((item) => <Fragment key={keyOf(item)}><TrashRow {...rowProps(item)} /></Fragment>)}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
      <PurgeModal
        request={purgeRequest}
        pending={purge.isPending}
        error={purge.error ? errorMessage(purge.error, "영구 삭제하지 못했습니다.") : null}
        onClose={() => setPurgeRequest(null)}
        onConfirm={() => purgeRequest && purge.mutate(purgeRequest)}
      />
      <RestoreConfirmModal
        relocations={restoreConfirm?.relocations ?? null}
        onClose={() => setRestoreConfirm(null)}
        onConfirm={() => {
          restoreConfirm?.run();
          setRestoreConfirm(null);
        }}
      />
    </Box>
    </PageGate>
  );
}
