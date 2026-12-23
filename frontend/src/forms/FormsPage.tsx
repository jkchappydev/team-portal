import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { ActionIcon, Alert, Box, Button, Group, Modal, Paper, Stack, Text, Title, Tooltip, UnstyledButton } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useMediaQuery } from "@mantine/hooks";
import { ApiError } from "../api/client";
import { deleteForm, FORMS_KEY, listForms, moveForm, uploadForm } from "../api/forms";
import type { FormDto } from "../api/forms";
import { dropSlotAt, moveIndexOf } from "../documents/dropSlot";
import { formatDate } from "../documents/format";
import { FilePreview } from "../documents/preview/FilePreview";
import { useReorderAnimation } from "../layout/reorderAnimation";
import { useLastValue } from "../layout/useLastValue";
import { showToast } from "../toast/toastStore";
import { isOverUploadLimit, oversizeWarning, UPLOAD_LIMIT_NOTICE } from "../api/uploadLimit";
import { formatFileSize } from "./formFile";
import { FileKindIcon } from "./FileKindIcon";
import { TrashIcon } from "../layout/SidebarIcons";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { PageGate } from "../layout/PageGate";

// 목록 줄을 끌 때 싣는 데이터 종류 (바깥에서 끌어온 파일과 구분)
const DRAG_TYPE = "application/x-portal-form";

// 다운로드 아이콘 (아래 화살표와 받침선)
function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 2.5v9M5 7.5l4 4 4-4M3 15h12" />
    </svg>
  );
}

// 목록으로 돌아가기 아이콘 (왼쪽 꺾쇠)
function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3.5 5.5 8l4.5 4.5" />
    </svg>
  );
}

// 미리보기로 넘어가기 아이콘 (오른쪽 꺾쇠)
function OpenIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

// 바깥에서 파일을 끌어오는 중인지 (목록 줄 끌기는 제외)
function isFileDrag(e: DragEvent): boolean {
  const types = Array.from(e.dataTransfer?.types ?? []);
  return types.includes("Files") && !types.includes(DRAG_TYPE);
}

// 팀 스페이스 "공유 보관함": 팀이 함께 쓰는 양식·자료 파일을 올리고, 미리보고, 내려받음
export function FormsPage() {
  const queryClient = useQueryClient();
  // 화면 진입 필수 데이터: 파일 목록 (받기 전 공통 로딩 표시, layout/PageGate)
  const formsQuery = useQuery({ queryKey: FORMS_KEY, queryFn: listForms });
  const { data: forms = [], error } = formsQuery;
  const [params, setParams] = useSearchParams();
  // 주소의 ?id= 로 고른 양식 (없거나 지워졌으면 맨 위 양식)
  const selectedId = Number(params.get("id"));
  const picked = forms.find((form) => form.id === selectedId) ?? null;
  // 목록과 미리보기가 위아래로 쌓이는 폭(62em 미만)은 두 단계: 목록만 보이고, 파일을 누르면 미리보기만 화면 가득
  // (파일이 많아도 미리보기가 목록 아래로 한없이 밀리지 않게)
  const stacked = useMediaQuery("(max-width: 61.99em)") ?? false;
  const selected = stacked ? picked : picked ?? forms[0] ?? null;
  const previewOnly = stacked && picked !== null;
  const navigate = useNavigate();
  const location = useLocation();
  // 넓은 화면은 고를 때마다 주소만 바꾸고, 두 단계 화면은 기록을 남겨 휴대폰 뒤로 가기로 목록에 돌아오게 함
  const select = (form: FormDto) => {
    if (stacked) setParams({ id: String(form.id) }, { state: { fromFormList: true } });
    else setParams({ id: String(form.id) }, { replace: true });
  };
  // 미리보기의 "목록": 목록에서 들어왔으면 뒤로 가기와 같게, 주소로 바로 들어왔으면 목록 주소로 바꿈
  const backToList = () => {
    if ((location.state as { fromFormList?: boolean } | null)?.fromFormList) navigate(-1);
    else setParams({}, { replace: true });
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  // 바깥 파일을 화면 위로 끌고 있는 동안 강조
  const [fileOver, setFileOver] = useState(false);
  const [deleting, setDeleting] = useState<FormDto | null>(null);
  // 창이 닫히는 동안에도 삭제할 이름을 그대로 보임
  const shownDeleting = useLastValue(deleting);

  const listRef = useRef<HTMLDivElement>(null);
  // 끌고 있는 양식과 가로선을 그을 줄 사이 위치 (0 = 맨 앞, forms.length = 맨 뒤)
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  useReorderAnimation(listRef, '[data-flip-id^="form-"]');

  // 고른 순서대로 하나씩 올려 목록에도 그 순서로 쌓이게 함 (실패한 파일만 알림)
  const upload = async (picked: File[]) => {
    // 한도(20MB)를 넘는 파일은 올리지 않고 경고만
    const tooLarge = picked.filter(isOverUploadLimit);
    if (tooLarge.length > 0) showToast(oversizeWarning(tooLarge.map((file) => file.name)));
    const files = picked.filter((file) => !isOverUploadLimit(file));
    if (files.length === 0) return;
    setUploading((count) => count + files.length);
    let last: FormDto | null = null;
    for (const file of files) {
      try {
        last = await uploadForm(file);
      } catch (e) {
        const reason = e instanceof ApiError ? e.message : "업로드하지 못했습니다.";
        showToast(`"${file.name}" 파일을 올리지 못했습니다. ${reason}`);
      } finally {
        setUploading((count) => count - 1);
      }
    }
    await queryClient.invalidateQueries({ queryKey: FORMS_KEY });
    // 방금 올린 양식을 바로 미리보기
    if (last) select(last);
  };

  // 화면 순서를 먼저 바꾸고 서버 반영 후 다시 조회 (실패 시 서버 순서로 복구)
  const reorder = useMutation({
    mutationFn: ({ id, index }: { id: number; index: number }) => moveForm(id, index),
    onMutate: ({ id, index }) => {
      const current = queryClient.getQueryData<FormDto[]>(FORMS_KEY) ?? [];
      const moving = current.find((f) => f.id === id);
      if (!moving) return;
      const others = current.filter((f) => f.id !== id);
      others.splice(index, 0, moving);
      queryClient.setQueryData(FORMS_KEY, others);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: FORMS_KEY }),
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteForm(id),
    // 삭제한 파일은 휴지통으로 가므로 휴지통 목록도 갱신
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: FORMS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
      setDeleting(null);
    },
  });
  const closeDelete = () => {
    setDeleting(null);
    remove.reset();
  };

  const slotOf = (e: DragEvent<HTMLElement>): number => {
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-form-row]") ?? []);
    return dropSlotAt(e.clientY, rows.map((row) => row.getBoundingClientRect()));
  };
  const lineOf = (index: number) => {
    if (slot === index) return "before";
    if (slot === forms.length && index === forms.length - 1) return "after";
    return undefined;
  };
  const endDrag = () => {
    setDraggingId(null);
    setSlot(null);
  };

  return (
    <PageGate queries={[formsQuery]} errorMessage="공유 보관함 목록을 불러오지 못했습니다.">
    <Stack maw={PAGE_MAX_WIDTH} gap="sm"
      onDragOver={(e: DragEvent<HTMLDivElement>) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setFileOver(true);
      }}
      onDragLeave={(e: DragEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileOver(false);
      }}
      onDrop={(e: DragEvent<HTMLDivElement>) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        setFileOver(false);
        void upload(Array.from(e.dataTransfer.files));
      }}
    >
      {!previewOnly && <PageHeader>
        <Group gap="xs">
          <PageTitle>공유 보관함</PageTitle>
          <Text size="sm" c="dimmed">{forms.length}개</Text>
        </Group>
        <Group gap="sm">
          <Text size="xs" c="dimmed">{UPLOAD_LIMIT_NOTICE}</Text>
          <Button loading={uploading > 0} onClick={() => fileInputRef.current?.click()}>파일 올리기</Button>
        </Group>
        <input ref={fileInputRef} type="file" multiple hidden aria-label="올릴 파일 선택"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(e.currentTarget.files ?? []);
            // 같은 파일을 다시 골라도 올라가도록 비움
            e.currentTarget.value = "";
            void upload(files);
          }} />
      </PageHeader>}
      {error && <Alert color="red">공유 보관함 목록을 불러오지 못했습니다.</Alert>}

      <Box className="forms-layout" data-file-over={fileOver || undefined}>
        {/* 왼쪽: 파일 목록 (두 단계 화면에서 미리보기 중이면 숨김) */}
        {!previewOnly && <Paper withBorder radius="md" p={6} className="forms-list">
          {forms.length === 0 ? (
            <Text size="sm" c="dimmed" ta="center" py="xl">업로드한 파일이 없습니다.</Text>
          ) : (
            <Box
              data-testid="form-list"
              onDragOver={(e: DragEvent<HTMLDivElement>) => {
                if (draggingId === null) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setSlot(slotOf(e));
              }}
              onDragLeave={(e: DragEvent<HTMLDivElement>) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(null);
              }}
              onDrop={(e: DragEvent<HTMLDivElement>) => {
                const id = draggingId;
                endDrag();
                if (id === null) return;
                e.preventDefault();
                e.stopPropagation();
                const index = moveIndexOf(slotOf(e), forms.findIndex((f) => f.id === id));
                if (index !== null) reorder.mutate({ id, index });
              }}
            >
              <Box ref={listRef}>
                {forms.map((form, index) => (
                  <FormRow key={form.id} form={form} selected={form.id === selected?.id} dropLine={lineOf(index)}
                    onSelect={() => select(form)} onDelete={() => setDeleting(form)}
                    onDragStart={() => setDraggingId(form.id)} onDragEnd={endDrag} />
                ))}
              </Box>
            </Box>
          )}
        </Paper>}

        {/* 오른쪽: 고른 파일 미리보기 (두 단계 화면은 파일을 골랐을 때만) */}
        {(!stacked || previewOnly) && <Paper withBorder radius="md" p="md" className="forms-preview">
          {selected ? (
            <Stack gap="md">
              {previewOnly && (
                <Button variant="subtle" color="gray" size="compact-sm" leftSection={<BackIcon />} onClick={backToList}
                  style={{ alignSelf: "flex-start" }} ml={-8}>
                  목록
                </Button>
              )}
              {/* 제목 줄 오른쪽 끝에 다운로드 (한글 파일명 그대로 내려받음), 크기·날짜는 왼쪽 목록에만 */}
              <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
                <Title order={4} style={{ minWidth: 0, wordBreak: "break-all" }}>
                  {selected.name}
                </Title>
                <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                  <ActionIcon component="a" href={selected.url} download={selected.name} variant="subtle" color="gray" size="lg"
                    aria-label={`${selected.name} 다운로드`} title="다운로드">
                    <DownloadIcon />
                  </ActionIcon>
                  {/* 두 단계 화면은 목록 줄에 휴지통을 두지 않고 미리보기 제목 줄에서 삭제 */}
                  {previewOnly && (
                    <ActionIcon className="trash-purge" variant="subtle" color="gray" size="lg"
                      aria-label={`${selected.name} 삭제`} title="삭제" onClick={() => setDeleting(selected)}>
                      <TrashIcon />
                    </ActionIcon>
                  )}
                </Group>
              </Group>
              <FilePreview url={selected.url} fileName={selected.name} />
            </Stack>
          ) : (
            <Text size="sm" c="dimmed" ta="center" py="xl">
              미리보기
            </Text>
          )}
        </Paper>}
      </Box>

      {/* 삭제 확인 (연락처·링크 삭제 확인 창과 같은 모양) */}
      <Modal opened={deleting !== null} onClose={closeDelete} title="파일 삭제" centered>
        <Stack>
          <Text size="sm">"{shownDeleting?.name}" 파일을 삭제하시겠습니까? 휴지통에서 30일 동안 복원할 수 있습니다.</Text>
          {remove.error && <Alert color="red">파일을 삭제하지 못했습니다.</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={closeDelete}>취소</Button>
            <Button variant="default" className="danger-button" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)} data-autofocus>삭제</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
    </PageGate>
  );
}

interface FormRowProps {
  form: FormDto;
  selected: boolean;
  dropLine?: "before" | "after";
  onSelect: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

// 양식 한 줄 (누르면 미리보기, 끌어서 순서 변경, 마우스를 올리면 휴지통 버튼으로 삭제, 다운로드는 미리보기 제목 줄)
function FormRow({ form, selected, dropLine, onSelect, onDelete, onDragStart, onDragEnd }: FormRowProps) {
  return (
    <Box className="form-row" data-form-row data-flip-id={`form-${form.id}`} data-selected={selected || undefined}
      data-drop-position={dropLine} draggable
      onDragStart={(e: DragEvent<HTMLDivElement>) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(DRAG_TYPE, String(form.id));
        onDragStart();
      }}
      onDragEnd={onDragEnd}>
      <UnstyledButton className="form-row-select" onClick={onSelect} aria-current={selected || undefined}
        aria-label={form.name}>
        <span className="form-row-icon"><FileKindIcon fileName={form.name} /></span>
        <Box style={{ minWidth: 0, flex: 1 }}>
          <Text size="sm" truncate title={form.name} fw={selected ? 600 : 400}>{form.name}</Text>
          {/* 파일 이름과 크기·날짜 줄 사이 2px */}
          <Text size="xs" c="dimmed" truncate mt={2}>{formatFileSize(form.size)} · {formatDate(form.createdAt)}</Text>
        </Box>
        {/* 두 단계 화면(목록·미리보기가 쌓이는 폭)에서는 누르면 미리보기로 넘어간다는 표시 */}
        <span className="form-row-open" aria-hidden><OpenIcon /></span>
      </UnstyledButton>
      {/* 삭제는 휴지통 버튼(확인 창), 다운로드는 오른쪽 미리보기 제목 줄 */}
      <Box className="form-row-menu">
        <Tooltip label="삭제" withArrow openDelay={300}>
          <ActionIcon className="trash-purge" variant="subtle" color="gray" aria-label={`${form.name} 삭제`} onClick={onDelete}>
            <TrashIcon />
          </ActionIcon>
        </Tooltip>
      </Box>
    </Box>
  );
}
