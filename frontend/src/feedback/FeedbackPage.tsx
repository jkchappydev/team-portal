import { useState } from "react";
import { useMediaQuery } from "@mantine/hooks";
import { Alert, Box, Button, Checkbox, Group, Modal, Pagination, Paper, Stack, Table, Text } from "@mantine/core";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import {
  createFeedback, deleteFeedback, FEEDBACK_KEY, FEEDBACK_PAGE_SIZE, listFeedback, markFeedbackDone, updateFeedback,
} from "../api/feedback";
import type { FeedbackDto, FeedbackRequest } from "../api/feedback";
import { useCurrentUser } from "../user/currentUser";
import { formatDate } from "../documents/format";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { SkeletonRows, SkeletonTableRows } from "../layout/LoadingSkeleton";
import { PageGate } from "../layout/PageGate";
import { useLastValue } from "../layout/useLastValue";
import { showToast } from "../toast/toastStore";
import { FeedbackDetail } from "./FeedbackDetail";
import { FeedbackDialog } from "./FeedbackDialog";
import { FeedbackDoneMark } from "./FeedbackDoneMark";

const errorText = (error: unknown, fallback: string) => (error instanceof ApiError ? error.message : fallback);

// 등록·수정 창 상태 (editing이 있으면 그 글 수정)
type DialogState = { editing: FeedbackDto | null } | null;

// 버그 및 건의 게시판: 목록(번호·제목·작성자·등록일·완료), 등록은 창으로, 줄을 누르면 상세 창
// 수정·삭제는 본인 글만, 완료 체크는 관리자만 (목록은 최신순 고정이라 끌어서 순서를 바꾸지 않음)
export function FeedbackPage() {
  const client = useQueryClient();
  const { user } = useCurrentUser();
  const admin = !!user?.admin;
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<FeedbackDto | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<FeedbackDto | null>(null);
  const deletingShown = useLastValue(deleting);
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;

  // 쪽을 바꿔 받는 동안 앞 목록을 그대로 보여 줌 (칸 높이가 줄었다 늘지 않게)
  const query = useQuery({
    queryKey: [...FEEDBACK_KEY, page],
    queryFn: () => listFeedback(page),
    placeholderData: keepPreviousData,
  });
  const { data, error, isPending } = query;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / FEEDBACK_PAGE_SIZE)) : 1;
  const refresh = () => void client.invalidateQueries({ queryKey: FEEDBACK_KEY });
  const mine = (item: FeedbackDto) => user !== null && item.createdBy === user.id;

  const save = useMutation({
    mutationFn: (request: FeedbackRequest) =>
      dialog?.editing ? updateFeedback(dialog.editing.id, request) : createFeedback(request),
    onSuccess: (saved) => {
      const editing = !!dialog?.editing;
      refresh();
      setDialog(null);
      // 수정이면 열려 있던 상세 창에 바뀐 내용을 보여 주고, 등록이면 첫 쪽으로
      if (editing) setSelected(saved);
      else setPage(0);
      showToast(editing ? "저장되었습니다" : "등록되었습니다");
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteFeedback(id),
    onSuccess: () => {
      refresh();
      setDeleting(null);
      setSelected(null);
      showToast("삭제되었습니다");
    },
  });
  const toggleDone = useMutation({
    mutationFn: (item: FeedbackDto) => markFeedbackDone(item.id, !item.doneAt),
    onSuccess: () => refresh(),
  });

  const openDialog = (editing: FeedbackDto | null) => {
    save.reset();
    setDialog({ editing });
  };
  // 완료 칸: 관리자는 체크 칸(누름이 상세 열기로 이어지지 않게), 그 외에는 완료된 글에만 체크 표시
  const doneCell = (item: FeedbackDto) => admin ? (
    <Checkbox aria-label={`${item.title} 완료`} checked={!!item.doneAt} disabled={toggleDone.isPending}
      onClick={(event) => event.stopPropagation()} onChange={() => toggleDone.mutate(item)} />
  ) : item.doneAt ? <FeedbackDoneMark /> : null;
  const emptyText = "등록된 버그 및 건의가 없습니다.";

  return (
    <PageGate queries={[query]} errorMessage="버그 및 건의 목록을 불러오지 못했습니다.">
    <Stack maw={PAGE_MAX_WIDTH} gap="lg">
      <PageHeader>
        <PageTitle>버그 및 건의</PageTitle>
        <Button onClick={() => openDialog(null)}>작성하기</Button>
      </PageHeader>

      {error && <Alert color="red">버그 및 건의 목록을 불러오지 못했습니다.</Alert>}
      {toggleDone.error && <Alert color="red">{errorText(toggleDone.error, "완료 표시를 저장하지 못했습니다.")}</Alert>}
      {mobile ? (
        // 좁은 화면: 글마다 한 덩어리 (번호·제목과 완료 표시, 작성자·등록일)
        <Paper withBorder radius="md" component="ul" m={0} p={0} style={{ listStyle: "none", overflow: "hidden" }} aria-label="버그 및 건의 목록">
          {isPending && !error && <li><SkeletonRows rows={4} rowHeight={64} divided /></li>}
          {!isPending && items.length === 0 && <Text component="li" size="sm" c="dimmed" ta="center" py="lg">{emptyText}</Text>}
          {items.map((item) => (
            <Box component="li" key={item.id} px={16} py={12} className="feedback-item" role="button" tabIndex={0}
              onClick={() => setSelected(item)} onKeyDown={(event) => { if (event.key === "Enter") setSelected(item); }}>
              <Group gap={8} justify="space-between" wrap="nowrap">
                <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                  <Text size="sm" c="dimmed" style={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{item.id}</Text>
                  <Text size="sm" truncate>{item.title}</Text>
                  {item.images.length > 0 && <ImageCount count={item.images.length} />}
                </Group>
                <Box style={{ flexShrink: 0 }}>{doneCell(item)}</Box>
              </Group>
              <Text size="xs" c="dimmed" mt={4}>{item.createdByName} · {formatDate(item.createdAt)}</Text>
            </Box>
          ))}
        </Paper>
      ) : (
        <Paper withBorder radius="md" px="md" py="xs">
          {/* 글이 없을 때 안내 문구 줄이 누를 수 있는 줄처럼 보이지 않게 hover 표시 제외 */}
          <Table verticalSpacing="sm" highlightOnHover={items.length > 0} style={{ tableLayout: "fixed" }}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={70}>번호</Table.Th>
                <Table.Th>제목</Table.Th>
                <Table.Th w={140}>작성자</Table.Th>
                <Table.Th w={110}>등록일</Table.Th>
                <Table.Th w={60} ta="center">완료</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isPending && !error && <SkeletonTableRows rows={5} columns={5} />}
              {!isPending && items.length === 0 && (
                <Table.Tr><Table.Td colSpan={5}><Text size="sm" c="dimmed" ta="center" py="md">{emptyText}</Text></Table.Td></Table.Tr>
              )}
              {items.map((item) => (
                <Table.Tr key={item.id} className="feedback-row" onClick={() => setSelected(item)}>
                  <Table.Td><Text size="sm" c="dimmed" style={{ fontVariantNumeric: "tabular-nums" }}>{item.id}</Text></Table.Td>
                  <Table.Td>
                    {/* 키보드로도 열 수 있게 제목을 버튼으로 */}
                    <button type="button" className="feedback-title" title={item.title}
                      onClick={(event) => { event.stopPropagation(); setSelected(item); }}>
                      <Group gap={6} wrap="nowrap">
                        <Text size="sm" truncate>{item.title}</Text>
                        {item.images.length > 0 && <ImageCount count={item.images.length} />}
                      </Group>
                    </button>
                  </Table.Td>
                  <Table.Td><Text size="sm" truncate>{item.createdByName}</Text></Table.Td>
                  <Table.Td><Text size="sm" style={{ fontVariantNumeric: "tabular-nums" }}>{formatDate(item.createdAt)}</Text></Table.Td>
                  <Table.Td><Group justify="center">{doneCell(item)}</Group></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}

      {totalPages > 1 && (
        <Group justify="center">
          <Pagination total={totalPages} value={page + 1} onChange={(value) => setPage(value - 1)} size="sm" siblings={mobile ? 0 : 1} />
        </Group>
      )}

      <FeedbackDetail item={selected} mine={!!selected && mine(selected)} onClose={() => setSelected(null)}
        onEdit={(item) => openDialog(item)} onDelete={(item) => { remove.reset(); setDeleting(item); }} />
      <FeedbackDialog opened={dialog !== null}
        editing={dialog?.editing ?? null}
        pending={save.isPending} error={save.error ? errorText(save.error, "저장하지 못했습니다.") : null}
        onClose={() => setDialog(null)} onSubmit={(request) => save.mutate(request)} />
      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title="해당 글을 삭제하시겠습니까?" centered>
        <Stack>
          <Text size="sm">"{deletingShown?.title}" 글을 삭제합니다. 삭제한 글은 복원할 수 없습니다.</Text>
          {remove.error && <Alert color="red">{errorText(remove.error, "삭제하지 못했습니다.")}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDeleting(null)}>취소</Button>
            <Button variant="default" className="danger-button" loading={remove.isPending} data-autofocus
              onClick={() => deleting && remove.mutate(deleting.id)}>삭제</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
    </PageGate>
  );
}

// 제목 옆 첨부 이미지 수
function ImageCount({ count }: { count: number }) {
  return (
    <Group gap={3} wrap="nowrap" c="dimmed" style={{ flexShrink: 0 }} aria-label={`이미지 ${count}장`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
      <Text size="xs" c="dimmed" aria-hidden="true">{count}</Text>
    </Group>
  );
}
