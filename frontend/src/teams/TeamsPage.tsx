import { useRef, useState } from "react";
import type { DragEvent } from "react";
import { ActionIcon, Alert, Box, Button, Group, Menu, Modal, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { ApiError } from "../api/client";
import {
  ADMIN_TEAMS_KEY, createSubTeam, createTeam, deleteSubTeam, deleteTeam, listAdminTeams, moveSubTeam, moveTeam, renameSubTeam,
  renameTeam,
} from "../api/adminTeams";
import type { AdminTeamDto } from "../api/adminTeams";
import { dropSlotAt, moveIndexOf } from "../documents/dropSlot";
import { useCurrentUser } from "../user/currentUser";

// 이름 입력 창: 팀 추가·소속 추가·이름 바꾸기
type NameDialog =
  | { kind: "team" }
  | { kind: "subTeam"; teamId: number; teamName: string }
  | { kind: "renameTeam"; id: number; name: string }
  | { kind: "renameSubTeam"; id: number; name: string };

type DeleteTarget = { kind: "team" | "subTeam"; id: number; name: string };

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : "처리하지 못했습니다.");

// 끌어서 같은 단계 안에서 순서 바꾸기 (팀끼리, 한 팀의 소속끼리), 놓일 자리는 줄 사이 가로선
function useListDrag(group: string, ids: number[], onMove: (id: number, index: number) => void) {
  const listRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const slotOf = (e: DragEvent<HTMLElement>) => {
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>(`:scope > [data-drag-row="${group}"]`) ?? []);
    return dropSlotAt(e.clientY, rows.map((row) => row.getBoundingClientRect()));
  };
  const lineOf = (index: number): "before" | "after" | undefined => {
    if (slot === index) return "before";
    if (slot === ids.length && index === ids.length - 1) return "after";
    return undefined;
  };
  const containerProps = {
    ref: listRef,
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      if (dragging === null) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      setSlot(slotOf(e));
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(null);
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => {
      const id = dragging;
      setSlot(null);
      setDragging(null);
      if (id === null) return;
      e.preventDefault();
      e.stopPropagation();
      const index = moveIndexOf(slotOf(e), ids.indexOf(id));
      if (index !== null) onMove(id, index);
    },
  };
  const rowProps = (id: number, index: number) => ({
    "data-drag-row": group,
    "data-drop-position": lineOf(index),
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.stopPropagation();
      e.dataTransfer.clearData();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "");
      setDragging(id);
    },
    onDragEnd: () => {
      setDragging(null);
      setSlot(null);
    },
  });
  return { containerProps, rowProps };
}

function RowMenu({ label, onRename, onDelete }: { label: string; onRename: () => void; onDelete: () => void }) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size="sm" aria-label={`${label} 메뉴`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
          </svg>
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={onRename}>이름 바꾸기</Menu.Item>
        <Menu.Item color="red" onClick={onDelete}>삭제</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function SubTeamList({ team, onMove, onRename, onDelete }: {
  team: AdminTeamDto;
  onMove: (id: number, index: number) => void;
  onRename: (id: number, name: string) => void;
  onDelete: (id: number, name: string) => void;
}) {
  const drag = useListDrag(`sub-${team.id}`, team.subTeams.map((s) => s.id), onMove);
  if (team.subTeams.length === 0) return <Text size="xs" c="dimmed" pl={28} pb={8}>소속 없음</Text>;
  return (
    <Box {...drag.containerProps} pb={4}>
      {team.subTeams.map((sub, index) => (
        <Group key={sub.id} className="team-admin-row" pl={28} pr={8} py={6} justify="space-between" wrap="nowrap"
          {...drag.rowProps(sub.id, index)}>
          <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
            <Text size="sm" truncate>{sub.name}</Text>
            <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{sub.memberCount}명</Text>
          </Group>
          <RowMenu label={sub.name} onRename={() => onRename(sub.id, sub.name)} onDelete={() => onDelete(sub.id, sub.name)} />
        </Group>
      ))}
    </Box>
  );
}

// 팀·소속(하위 팀) 관리: 추가·이름 바꾸기·삭제·끌어서 순서 바꾸기 (관리자·개발자만)
// 이름을 바꾸면 부서원·프로젝트·링크·연락처에 저장된 이름도 함께 바뀌고, 쓰는 곳이 있는 팀·소속은 지울 수 없음
export function TeamsPage() {
  const queryClient = useQueryClient();
  const { user, me } = useCurrentUser();
  const { data: teams = [], error } = useQuery({ queryKey: ADMIN_TEAMS_KEY, queryFn: listAdminTeams, enabled: !!user?.admin });
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);

  const applied = (list: AdminTeamDto[]) => {
    queryClient.setQueryData(ADMIN_TEAMS_KEY, list);
    // 팀 선택 목록·소속 목록·부서원 소속 이름 등 다른 화면도 새로 받음
    void queryClient.invalidateQueries({ queryKey: ["teams"] });
    void queryClient.invalidateQueries({ queryKey: ["members"] });
  };
  const save = useMutation({
    mutationFn: (dialog: NameDialog) => {
      const value = name.trim();
      switch (dialog.kind) {
        case "team": return createTeam(value);
        case "subTeam": return createSubTeam(dialog.teamId, value);
        case "renameTeam": return renameTeam(dialog.id, value);
        case "renameSubTeam": return renameSubTeam(dialog.id, value);
      }
    },
    onSuccess: (list) => {
      applied(list);
      setNameDialog(null);
    },
  });
  const remove = useMutation({
    mutationFn: (target: DeleteTarget) => (target.kind === "team" ? deleteTeam(target.id) : deleteSubTeam(target.id)),
    onSuccess: (list) => {
      applied(list);
      setDeleting(null);
    },
  });
  const move = useMutation({
    mutationFn: ({ kind, id, index }: { kind: "team" | "subTeam"; id: number; index: number }) =>
      (kind === "team" ? moveTeam(id, index) : moveSubTeam(id, index)),
    onSuccess: applied,
  });
  const teamDrag = useListDrag("team", teams.map((t) => t.id), (id, index) => move.mutate({ kind: "team", id, index }));

  const openName = (dialog: NameDialog, initial = "") => {
    save.reset();
    setName(initial);
    setNameDialog(dialog);
  };
  const openDelete = (target: DeleteTarget) => {
    remove.reset();
    setDeleting(target);
  };

  // 관리자가 아니면 부서원 목록으로 보냄 (로그인 정보를 받은 뒤 판단)
  if (me && !user?.admin) return <Navigate to="/team" replace />;

  const dialogTitle = nameDialog?.kind === "team" ? "팀 추가"
    : nameDialog?.kind === "subTeam" ? `${nameDialog.teamName}에 소속 추가` : "이름 바꾸기";

  return (
    <Stack maw={720} gap="xl">
      <Title order={3}>팀 관리</Title>
      <Stack gap="sm">
        <Group justify="space-between">
          <Group gap="xs">
            <Title order={5}>팀</Title>
            <Text size="sm" c="dimmed">{teams.length}개</Text>
          </Group>
          <Group gap="sm">
            {teams.length > 1 && <Text size="xs" c="dimmed">드래그하여 순서를 변경할 수 있습니다.</Text>}
            <Button size="xs" onClick={() => openName({ kind: "team" })}>+ 팀 추가</Button>
          </Group>
        </Group>
        {error && <Alert color="red">팀 목록을 불러오지 못했습니다.</Alert>}
        {move.error && <Alert color="red">{errorText(move.error)}</Alert>}
        <Paper withBorder radius="md" py={4}>
          <Box {...teamDrag.containerProps}>
            {teams.map((team, index) => (
              <Box key={team.id} className="team-admin-block" {...teamDrag.rowProps(team.id, index)}>
                <Group className="team-admin-row" px={8} py={8} justify="space-between" wrap="nowrap">
                  <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                    <Text size="sm" fw={600} truncate>{team.name}</Text>
                    <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>부서원 {team.memberCount}명</Text>
                  </Group>
                  <Group gap={4} wrap="nowrap">
                    <Button size="compact-xs" variant="subtle" color="gray"
                      onClick={() => openName({ kind: "subTeam", teamId: team.id, teamName: team.name })}>+ 소속 추가</Button>
                    <RowMenu label={team.name} onRename={() => openName({ kind: "renameTeam", id: team.id, name: team.name }, team.name)}
                      onDelete={() => openDelete({ kind: "team", id: team.id, name: team.name })} />
                  </Group>
                </Group>
                <SubTeamList team={team}
                  onMove={(id, to) => move.mutate({ kind: "subTeam", id, index: to })}
                  onRename={(id, value) => openName({ kind: "renameSubTeam", id, name: value }, value)}
                  onDelete={(id, value) => openDelete({ kind: "subTeam", id, name: value })} />
              </Box>
            ))}
          </Box>
        </Paper>
      </Stack>

      <Modal opened={nameDialog !== null} onClose={() => setNameDialog(null)} title={dialogTitle} size="sm" centered>
        <form onSubmit={(e) => {
          e.preventDefault();
          if (nameDialog && name.trim()) save.mutate(nameDialog);
        }}>
          <Stack>
            <TextInput label="이름" required data-autofocus value={name} maxLength={50}
              onChange={(e) => setName(e.currentTarget.value)} />
            {save.error && <Alert color="red">{errorText(save.error)}</Alert>}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setNameDialog(null)}>취소</Button>
              <Button type="submit" loading={save.isPending} disabled={!name.trim()}>
                {nameDialog?.kind === "renameTeam" || nameDialog?.kind === "renameSubTeam" ? "저장" : "추가"}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title={`${deleting?.name ?? ""}을(를) 삭제할까요?`} size="sm" centered>
        <Text size="sm" mb="md">
          {deleting?.kind === "team" ? "팀과 그 아래 소속이 함께 삭제됩니다." : "소속이 삭제됩니다."} 삭제하면 되돌릴 수 없습니다.
        </Text>
        {remove.error && <Alert color="red" mb="sm">{errorText(remove.error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setDeleting(null)}>취소</Button>
          <Button color="red" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting)}>삭제</Button>
        </Group>
      </Modal>
    </Stack>
  );
}
