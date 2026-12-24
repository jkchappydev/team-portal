import { useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import { ActionIcon, Alert, Box, Button, Group, Menu, Modal, Paper, Stack, Text, TextInput } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import {
  ADMIN_TEAMS_KEY, createSubTeam, createTeam, deleteSubTeam, deleteTeam, listAdminTeams, moveSubTeam, moveTeam, renameSubTeam,
  renameDepartment, renameTeam,
} from "../api/adminTeams";
import type { AdminTeamDto } from "../api/adminTeams";
import { placeMember } from "../api/members";
import type { MemberDto } from "../api/members";
import { dropSlotAt, moveIndexOf } from "../documents/dropSlot";
import { listSubTeams, listTeams } from "../api/teams";
import { RankBadge } from "./RankBadge";
import { DEPARTMENT_KEY, useDepartmentName } from "./department";

// 이름 입력 창: 팀 추가·소속 추가·이름 수정
type NameDialog =
  | { kind: "team" }
  | { kind: "subTeam"; teamId: number; teamName: string }
  | { kind: "renameTeam"; id: number; name: string }
  | { kind: "renameSubTeam"; id: number; name: string }
  | { kind: "renameDepartment" };

type DeleteTarget = { kind: "team" | "subTeam"; id: number; name: string };

// 부서원이 들어가는 묶음 (사업부 직속, 팀 바로 아래, 팀의 소속 아래)
interface MemberGroup {
  key: string;
  team: string | null;
  subTeam: string | null;
  members: MemberDto[];
}

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : "처리하지 못했습니다.");

// 같은 단계 안에서 끌어서 순서 바꾸기 (팀끼리, 한 팀의 소속끼리): 잡는 곳은 머리 줄, 놓일 자리는 묶음 사이 가로선
function useListDrag(group: string, ids: number[], enabled: boolean, onMove: (id: number, index: number) => void) {
  const listRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const slotOf = (e: DragEvent<HTMLElement>) => {
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>(`:scope > [data-drag-row="${group}"]`) ?? []);
    return dropSlotAt(e.clientY, rows.map((row) => row.getBoundingClientRect()));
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
  // 묶음 전체 (가로선 위치)
  const rowProps = (index: number) => ({
    "data-drag-row": group,
    "data-drop-position": slot === index ? "before" : slot === ids.length && index === ids.length - 1 ? "after" : undefined,
  });
  // 잡는 곳 (머리 줄)
  const handleProps = (id: number) => (enabled ? {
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
  } : {});
  return { containerProps, rowProps, handleProps };
}

// 맨 위 부서 줄은 삭제 없이 이름 수정만
// 부서·팀 줄 ⋯ 메뉴: 이름 수정, 아래 단계 추가(하위 부서·하위 팀 추가), 구분선 아래 삭제 (다른 화면 메뉴와 같은 모양)
function RowMenu({ label, add, renameLabel, onRename, onDelete }: { label: string; add?: { label: string; onClick: () => void }; renameLabel: string; onRename: () => void; onDelete?: () => void }) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label={`${label} 메뉴`}>⋯</ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={onRename}>{renameLabel}</Menu.Item>
        {add && <Menu.Item onClick={add.onClick}>{add.label}</Menu.Item>}
        {onDelete && (
          <>
            <Menu.Divider />
            <Menu.Item color="red" onClick={onDelete}>삭제</Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

// 보기 전용: 누구나 읽는 부서·팀 이름 목록으로 트리 구조를 만들고 인원은 부서원 목록에서 셈 (id는 화면용 순번)
function usePublicTeams(members: MemberDto[], enabled: boolean): { data: AdminTeamDto[] | undefined; error: Error | null } {
  const names = useQuery({ queryKey: ["teams"], queryFn: listTeams, enabled, staleTime: 5 * 60_000 });
  const subs = useQuery({ queryKey: ["teams", "sub"], queryFn: listSubTeams, enabled, staleTime: 5 * 60_000 });
  if (!names.data) return { data: undefined, error: names.error };
  const active = members.filter((m) => m.active);
  const data = names.data.map((team, i) => ({
    id: i + 1,
    name: team,
    memberCount: active.filter((m) => m.team === team).length,
    subTeams: (subs.data?.[team] ?? []).map((sub, j) => ({ id: (i + 1) * 1000 + j, name: sub, memberCount: active.filter((m) => m.team === team && m.subTeam === sub).length })),
  }));
  return { data, error: names.error ?? subs.error };
}

interface TreeProps {
  members: MemberDto[];
  // 부서원 줄 오른쪽 (권한 배지·⋯ 메뉴), 부서원 관리 화면에서 넘겨 줌
  renderMemberActions: (member: MemberDto) => ReactNode;
  // 직책 배지 옆에 붙일 배지 (부서 관리의 관리자·개발자 권한)
  renderMemberBadges?: (member: MemberDto) => ReactNode;
  // 끌어서 순서·소속 바꾸기 (넓은 화면에서만)
  canDrag: boolean;
  onMembersChanged: () => void;
  // false: 부서원 목록용 보기 전용 (부서·팀 추가·수정·삭제 메뉴 없음, 관리자 API 대신 공개 부서·팀 목록 사용)
  editable?: boolean;
}

// 부서원 관리: 팀 › 소속 순서로 묶고 그 아래에 부서원 (팀·소속 추가·이름 수정·삭제·순서 변경, 부서원은 끌어 놓아 팀·소속·순서 변경)
// 팀·소속 이름을 바꾸면 부서원·프로젝트·링크·연락처에 저장된 이름도 함께 바뀌고, 쓰는 곳이 있으면 지울 수 없음
export function OrgTree({ members, renderMemberActions, renderMemberBadges, canDrag: canDragProp, onMembersChanged, editable = true }: TreeProps) {
  const queryClient = useQueryClient();
  const canDrag = editable && canDragProp;
  const adminTeams = useQuery({ queryKey: ADMIN_TEAMS_KEY, queryFn: listAdminTeams, enabled: editable });
  const publicTeams = usePublicTeams(members, !editable);
  const { data: teams = [], error } = editable ? adminTeams : publicTeams;
  const departmentName = useDepartmentName();
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);

  const applied = (list: AdminTeamDto[]) => {
    queryClient.setQueryData(ADMIN_TEAMS_KEY, list);
    // 팀 선택 목록·소속 목록, 부서원에 저장된 팀·소속 이름도 새로 받음
    void queryClient.invalidateQueries({ queryKey: ["teams"] });
    onMembersChanged();
  };
  const save = useMutation({
    mutationFn: (dialog: NameDialog): Promise<string | AdminTeamDto[]> => {
      const value = name.trim();
      switch (dialog.kind) {
        case "team": return createTeam(value);
        case "subTeam": return createSubTeam(dialog.teamId, value);
        case "renameTeam": return renameTeam(dialog.id, value);
        case "renameSubTeam": return renameSubTeam(dialog.id, value);
        case "renameDepartment": return renameDepartment(value);
      }
    },
    onSuccess: (result) => {
      if (typeof result === "string") {
        // 부서 이름: 상단 바·부서 선택과 부서원에 저장된 부서 이름도 새로 받음
        queryClient.setQueryData(DEPARTMENT_KEY, result);
        onMembersChanged();
      } else {
        applied(result);
      }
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
  const moveGroup = useMutation({
    mutationFn: ({ kind, id, index }: { kind: "team" | "subTeam"; id: number; index: number }) =>
      (kind === "team" ? moveTeam(id, index) : moveSubTeam(id, index)),
    onSuccess: applied,
  });
  const place = useMutation({
    mutationFn: ({ id, group, beforeId }: { id: number; group: MemberGroup; beforeId: number | null }) =>
      placeMember(id, group.team, group.subTeam, beforeId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_TEAMS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["annualLeaves"] });
      void queryClient.invalidateQueries({ queryKey: ["weeklyReport", "team"] });
      onMembersChanged();
    },
  });
  const teamDrag = useListDrag("team", teams.map((t) => t.id), canDrag, (id, index) => moveGroup.mutate({ kind: "team", id, index }));

  // 부서원 끌기: 끄는 부서원, 놓일 묶음과 그 안의 줄 사이 위치
  const [draggingMember, setDraggingMember] = useState<number | null>(null);
  const [memberDrop, setMemberDrop] = useState<{ key: string; slot: number } | null>(null);

  // 팀이 없거나 팀 목록에 없는 팀(예전 이름 등)인 부서원은 사업부 직속, 팀 소속 목록에 없는 소속은 팀 바로 아래로
  const groupOf = (team: string | null, subTeam: string | null): MemberGroup => ({
    key: `${team ?? ""}::${subTeam ?? ""}`, team, subTeam,
    members: members.filter((m) => {
      const known = teams.find((t) => t.name === m.team);
      if (!known) return team === null;
      if (m.team !== team) return false;
      const knownSub = known.subTeams.some((s) => s.name === m.subTeam) ? m.subTeam ?? null : null;
      return knownSub === subTeam;
    }),
  });

  const openName = (dialog: NameDialog, initial = "") => {
    save.reset();
    setName(initial);
    setNameDialog(dialog);
  };
  const openDelete = (target: DeleteTarget) => {
    remove.reset();
    setDeleting(target);
  };

  // header: 묶음 맨 위에 둘 머리 줄 (부서·팀·소속 줄 위에 놓아도 그 묶음으로 옮겨지게)
  // showEmpty: 비었을 때 "부서원 없음" 표시 (소속이 있는 팀의 팀 바로 아래 묶음은 표시하지 않음)
  const renderGroup = (group: MemberGroup, indent: number, header?: ReactNode, showEmpty = true) => {
    const slotOf = (e: DragEvent<HTMLElement>) => {
      const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(":scope > [data-member-row]"));
      return dropSlotAt(e.clientY, rows.map((row) => row.getBoundingClientRect()));
    };
    const active = memberDrop?.key === group.key;
    // 끄는 부서원의 제자리(바로 위·아래)는 옮겨지지 않으므로 틈을 벌리지 않음
    const own = group.members.findIndex((m) => m.id === draggingMember);
    const slot = active && !(own >= 0 && (memberDrop!.slot === own || memberDrop!.slot === own + 1)) ? memberDrop!.slot : null;
    return (
      <Box className="org-member-group" data-drop-target={active || undefined} pb={2}
        onDragOver={(e) => {
          if (draggingMember === null) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          setMemberDrop({ key: group.key, slot: slotOf(e) });
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMemberDrop((d) => (d?.key === group.key ? null : d));
        }}
        onDrop={(e) => {
          const id = draggingMember;
          setDraggingMember(null);
          setMemberDrop(null);
          if (id === null) return;
          e.preventDefault();
          e.stopPropagation();
          const slot = slotOf(e);
          const own = group.members.findIndex((m) => m.id === id);
          // 같은 묶음의 제자리면 그대로
          if (own >= 0 && (slot === own || slot === own + 1)) return;
          const before = group.members[slot];
          place.mutate({ id, group, beforeId: before ? before.id : null });
        }}>
        {header}
        {/* 빈 묶음: 평소엔 "부서원 없음", 끌어서 올리면 글이 서서히 사라짐 (높이는 그대로라 들썩이지 않음) */}
        {group.members.length === 0 && showEmpty && group.team !== null && (
          <Text className="org-empty-text" data-indent={indent} data-hidden={active || undefined} size="xs" c="dimmed" pl={indent} py={6}>{group.subTeam !== null ? "팀원 없음" : "부서원 없음"}</Text>
        )}
        {/* 글이 없는 빈 묶음(사업부 직속 등): 끄는 동안만 두고, 올리면 놓을 자리가 부드럽게 열림 */}
        {group.members.length === 0 && !(showEmpty && group.team !== null) && draggingMember !== null && (
          <Box className="org-drop-slot" data-open={active || undefined} />
        )}
        {group.members.map((member, index) => (
          <Group key={member.id} data-member-row data-static={!editable || undefined} data-indent={indent} className="org-member-row" pl={indent} pr={12} py={6} justify="space-between" wrap="nowrap"
            data-drop-position={slot === index ? "before"
              : slot === group.members.length && index === group.members.length - 1 ? "after" : undefined}
            style={member.active ? undefined : { opacity: 0.55 }}
            {...(canDrag ? {
              draggable: true,
              onDragStart: (e: DragEvent<HTMLElement>) => {
                e.stopPropagation();
                e.dataTransfer.clearData();
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", "");
                setDraggingMember(member.id);
              },
              onDragEnd: () => {
                setDraggingMember(null);
                setMemberDrop(null);
              },
            } : {})}>
            <Box style={{ minWidth: 0 }}>
              <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                <Text size="sm" fw={500} style={{ flexShrink: 0 }}>{member.name}</Text>
                {member.jobRank && <RankBadge rank={member.jobRank} />}
                {renderMemberBadges?.(member)}
                {member.email && <Text size="xs" c="dimmed" truncate visibleFrom="sm">{member.email}</Text>}
              </Group>
              {/* 좁은 화면: 오른쪽 열 대신 이름 아래에 이메일 한 줄, 내선·전화 한 줄 (넓은 화면과 같은 정보) */}
              <Box hiddenFrom="sm" mt={2}>
                {member.email && <Text size="xs" c="dimmed" truncate>{member.email}</Text>}
                {(member.extension || member.phone) && (
                  <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                    {[member.extension ? `내선 ${member.extension}` : null, member.phone].filter(Boolean).join(" · ")}
                  </Text>
                )}
              </Box>
            </Box>
            {/* 내선·전화는 오른쪽 고정 폭 열로 두어 들여쓰기와 상관없이 줄마다 세로로 맞춤 */}
            <Group gap="md" wrap="nowrap" style={{ flexShrink: 0 }}>
              <Text size="xs" c="dimmed" w={64} visibleFrom="sm">{member.extension ? `내선 ${member.extension}` : "-"}</Text>
              <Text size="xs" c="dimmed" w={104} visibleFrom="sm">{member.phone || "-"}</Text>
              {renderMemberActions(member)}
            </Group>
          </Group>
        ))}
      </Box>
    );
  };

  // 창 제목은 ⋯ 메뉴 문구(부서명 수정·팀명 수정)와 같게
  const dialogTitle = nameDialog?.kind === "team" ? `${departmentName} 하위 부서 추가`
    : nameDialog?.kind === "subTeam" ? `${nameDialog.teamName} 하위 팀 추가` : nameDialog ? `${"name" in nameDialog ? nameDialog.name : departmentName} ${nameDialog.kind === "renameSubTeam" ? "팀명" : "부서명"} 수정` : "";
  const unassigned = groupOf(null, null);

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        {/* 인원 수는 바로 아래 부서 줄에 있으므로 제목에는 두지 않음 */}
        <Text fw={700}>부서원</Text>
        {canDrag && <Text size="xs" c="dimmed">드래그하여 부서·팀 순서를 변경할 수 있습니다.</Text>}
      </Group>
      {error && <Alert color="red">부서 목록을 불러오지 못했습니다.</Alert>}
      {(moveGroup.error || place.error) && <Alert color="red">{errorText(moveGroup.error ?? place.error)}</Alert>}
      <Paper withBorder radius="md" pb={6}>
        {/* 맨 위는 부서(문화콘텐츠사업부), 그 아래 팀 › 소속 › 부서원 */}
        {/* 부서 줄과 그 바로 아래 사업부 직속(팀이 없거나 팀 목록에 없는 팀인 사람)을 한 묶음으로: 부서 줄 위에 끌어 놓아도 사업부 직속이 됨 */}
        {renderGroup(unassigned, 36, (
          <Group className="org-dept-row" pl={16} pr={12} py={12} justify="space-between" wrap="nowrap">
            <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
              <Text fw={700} truncate>{departmentName}</Text>
              <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{members.filter((m) => m.active).length}명</Text>
            </Group>
            {/* 부서 추가·부서명 수정은 ⋯ 메뉴 안 */}
            <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
              {editable && <RowMenu label={departmentName} add={{ label: "하위 부서 추가", onClick: () => openName({ kind: "team" }) }} renameLabel="부서명 수정"
                onRename={() => openName({ kind: "renameDepartment" }, departmentName)} />}
            </Group>
          </Group>
        ))}
        <Box {...teamDrag.containerProps}>
          {teams.map((team, index) => (
            <TeamBlock key={team.id} team={team} index={index} teamDrag={teamDrag} canDrag={canDrag} editable={editable}
              direct={groupOf(team.name, null)} subGroups={team.subTeams.map((s) => groupOf(team.name, s.name))}
              renderGroup={renderGroup}
              onAddSubTeam={() => openName({ kind: "subTeam", teamId: team.id, teamName: team.name })}
              onRenameTeam={() => openName({ kind: "renameTeam", id: team.id, name: team.name }, team.name)}
              onDeleteTeam={() => openDelete({ kind: "team", id: team.id, name: team.name })}
              onMoveSubTeam={(id, to) => moveGroup.mutate({ kind: "subTeam", id, index: to })}
              onRenameSubTeam={(id, value) => openName({ kind: "renameSubTeam", id, name: value }, value)}
              onDeleteSubTeam={(id, value) => openDelete({ kind: "subTeam", id, name: value })} />
          ))}
        </Box>
      </Paper>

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

      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title={`${deleting?.name ?? ""}을(를) 삭제하시겠습니까?`} size="sm" centered>
        <Text size="sm" mb="md">
          {deleting?.kind === "team" ? "부서 및 하위 팀이 함께 삭제됩니다." : "팀이 삭제됩니다."} 삭제하면 되돌릴 수 없습니다.
        </Text>
        {remove.error && <Alert color="red" mb="sm" style={{ whiteSpace: "pre-line" }}>{errorText(remove.error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setDeleting(null)}>취소</Button>
          <Button variant="default" className="danger-button" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting)}>삭제</Button>
        </Group>
      </Modal>
    </Stack>
  );
}

// 팀 한 묶음: 팀 머리 줄, 팀 바로 아래 부서원, 소속마다 머리 줄과 그 부서원
function TeamBlock({ team, index, teamDrag, canDrag, editable, direct, subGroups, renderGroup, onAddSubTeam, onRenameTeam, onDeleteTeam,
  onMoveSubTeam, onRenameSubTeam, onDeleteSubTeam }: {
  team: AdminTeamDto;
  index: number;
  teamDrag: ReturnType<typeof useListDrag>;
  canDrag: boolean;
  editable: boolean;
  direct: MemberGroup;
  subGroups: MemberGroup[];
  renderGroup: (group: MemberGroup, indent: number, header?: ReactNode, showEmpty?: boolean) => ReactNode;
  onAddSubTeam: () => void;
  onRenameTeam: () => void;
  onDeleteTeam: () => void;
  onMoveSubTeam: (id: number, index: number) => void;
  onRenameSubTeam: (id: number, name: string) => void;
  onDeleteSubTeam: (id: number, name: string) => void;
}) {
  const subDrag = useListDrag(`sub-${team.id}`, team.subTeams.map((s) => s.id), canDrag, onMoveSubTeam);
  return (
    <Box className="org-team-block" {...teamDrag.rowProps(index)}>
      {/* 팀 줄과 소속 없이 팀에 바로 속한 부서원을 한 묶음으로 (팀 줄 위에 놓아도 그 팀으로 옮겨짐) */}
      {renderGroup(direct, 56, (
      <Group className="org-head-row" data-indent={36} data-draggable={canDrag || undefined} pl={36} pr={12} py={8} justify="space-between" wrap="nowrap"
        {...teamDrag.handleProps(team.id)}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <Text size="sm" fw={700} truncate>{team.name}</Text>
          <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{team.memberCount}명</Text>
        </Group>
        <Group gap={4} wrap="nowrap">
          {editable && <RowMenu label={team.name} add={{ label: "하위 팀 추가", onClick: onAddSubTeam }} renameLabel="부서명 수정" onRename={onRenameTeam} onDelete={onDeleteTeam} />}
        </Group>
      </Group>
      ), team.subTeams.length === 0)}
      <Box {...subDrag.containerProps}>
        {team.subTeams.map((sub, subIndex) => (
          <Box key={sub.id} {...subDrag.rowProps(subIndex)}>
            {/* 소속 줄과 그 부서원을 한 묶음으로 (소속 줄 위에 놓아도 그 소속으로 옮겨짐) */}
            {renderGroup(subGroups[subIndex], 76, (
            <Group className="org-head-row" data-indent={56} data-draggable={canDrag || undefined} pl={56} pr={12} py={8} justify="space-between" wrap="nowrap"
              {...subDrag.handleProps(sub.id)}>
              <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                <Text size="sm" fw={600} truncate>{sub.name}</Text>
              </Group>
              {editable && <RowMenu label={sub.name} renameLabel="팀명 수정" onRename={() => onRenameSubTeam(sub.id, sub.name)} onDelete={() => onDeleteSubTeam(sub.id, sub.name)} />}
            </Group>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
