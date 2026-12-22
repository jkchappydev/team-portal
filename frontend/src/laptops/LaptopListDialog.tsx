import { useState } from "react";
import type { DragEvent } from "react";
import { ActionIcon, Alert, Box, Button, Group, Menu, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { createLaptop, deleteLaptop, LAPTOPS_KEY, moveLaptop, updateLaptop } from "../api/laptops";
import type { LaptopDto } from "../api/laptops";
import { dropSlotAt, moveIndexOf } from "../documents/dropSlot";
import { useLastValue } from "../layout/useLastValue";

type Editing = { id: number | null; name: string; memo: string };

// 노트북 목록 관리 (관리자): 추가·이름과 메모 수정·삭제, 끌어서 순서 변경
export function LaptopListDialog({ opened, laptops, onClose }: { opened: boolean; laptops: LaptopDto[]; onClose: () => void }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<LaptopDto | null>(null);
  // 안쪽 창이 닫히는 동안에도 제목·입력 내용 유지
  const editingShown = useLastValue(editing);
  const deletingShown = useLastValue(deleting);
  const [dragging, setDragging] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const applied = (list: LaptopDto[]) => client.setQueryData(LAPTOPS_KEY, list);

  const save = useMutation({
    mutationFn: (value: Editing) => (value.id === null ? createLaptop(value.name.trim(), value.memo.trim())
      : updateLaptop(value.id, value.name.trim(), value.memo.trim())),
    onSuccess: (list) => { applied(list); setEditing(null); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteLaptop(id),
    onSuccess: (list) => { applied(list); setDeleting(null); },
  });
  const move = useMutation({ mutationFn: ({ id, index }: { id: number; index: number }) => moveLaptop(id, index), onSuccess: applied });
  const error = save.error ?? remove.error ?? move.error;

  const slotOf = (e: DragEvent<HTMLElement>) =>
    dropSlotAt(e.clientY, Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-drag-row]")).map((row) => row.getBoundingClientRect()));

  return (
    <Modal opened={opened} onClose={onClose} title="노트북 관리" centered>
      <Stack>
        {error && <Alert color="red">{error instanceof ApiError ? error.message : "저장하지 못했습니다."}</Alert>}
        <Text size="xs" c="dimmed">드래그하여 순서를 변경할 수 있습니다.</Text>
        <Box
          onDragOver={(e) => { if (dragging === null) return; e.preventDefault(); setSlot(slotOf(e)); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(null); }}
          onDrop={(e) => {
            e.preventDefault();
            const from = laptops.findIndex((l) => l.id === dragging);
            const index = from >= 0 ? moveIndexOf(slotOf(e), from) : null;
            if (dragging !== null && index !== null) move.mutate({ id: dragging, index });
            setDragging(null);
            setSlot(null);
          }}>
          {laptops.map((laptop, index) => (
            <Group key={laptop.id} data-drag-row className="org-member-row" draggable px={8} py={6} justify="space-between" wrap="nowrap"
              style={{ cursor: "grab" }}
              data-drop-position={slot === index ? "before" : slot === laptops.length && index === laptops.length - 1 ? "after" : undefined}
              onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); setDragging(laptop.id); }}
              onDragEnd={() => { setDragging(null); setSlot(null); }}>
              <Box style={{ minWidth: 0 }}>
                <Text size="sm" fw={500} truncate>{laptop.name}</Text>
                {laptop.memo && <Text size="xs" c="dimmed" truncate>{laptop.memo}</Text>}
              </Box>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <ActionIcon variant="subtle" color="gray" aria-label={`${laptop.name} 메뉴`}>⋯</ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item onClick={() => { save.reset(); setEditing({ id: laptop.id, name: laptop.name, memo: laptop.memo ?? "" }); }}>수정</Menu.Item>
                  <Menu.Item color="red" onClick={() => { remove.reset(); setDeleting(laptop); }}>삭제</Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Group>
          ))}
        </Box>
        <Group justify="flex-end">
          <Button variant="default" onClick={() => { save.reset(); setEditing({ id: null, name: "", memo: "" }); }}>노트북 추가</Button>
        </Group>
      </Stack>

      <Modal opened={editing !== null} onClose={() => setEditing(null)} title={editingShown?.id === null ? "노트북 추가" : "노트북 수정"} centered>
        {editingShown && (
          <Stack>
            {save.error && <Alert color="red">{save.error instanceof ApiError ? save.error.message : "저장하지 못했습니다."}</Alert>}
            <TextInput label="이름" withAsterisk placeholder={'예: 그램 1 (17", 네이비 가방)'} maxLength={100} value={editingShown.name}
              onChange={(e) => setEditing({ ...editingShown, name: e.currentTarget.value })} />
            <TextInput label="메모" placeholder="관리 번호 등" maxLength={200} value={editingShown.memo}
              onChange={(e) => setEditing({ ...editingShown, memo: e.currentTarget.value })} />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setEditing(null)}>취소</Button>
              <Button disabled={!editingShown.name.trim()} loading={save.isPending} onClick={() => save.mutate(editingShown)}>
                {editingShown.id === null ? "추가" : "저장"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title={`${deletingShown?.name ?? ""}을(를) 삭제하시겠습니까?`} centered>
        {remove.error && <Alert color="red" mb="sm">{remove.error instanceof ApiError ? remove.error.message : "삭제하지 못했습니다."}</Alert>}
        <Text size="sm" mb="md">대여 기록이 있는 노트북은 삭제할 수 없습니다. 삭제하면 되돌릴 수 없습니다.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setDeleting(null)}>취소</Button>
          <Button variant="default" className="danger-button" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>삭제</Button>
        </Group>
      </Modal>
    </Modal>
  );
}
