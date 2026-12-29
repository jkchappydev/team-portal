import { useState } from "react";
import type { DragEvent, ReactNode } from "react";
import { ActionIcon, Alert, Box, Button, Group, Menu, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { createMonitorTarget, deleteMonitorTarget, moveMonitorTarget, SERVICES_KEY, updateMonitorTarget } from "../api/monitor";
import type { ServerStatusDto, ServiceCheckDto, ServiceStatusDto } from "../api/monitor";
import { dropSlotAt, moveIndexOf } from "../documents/dropSlot";
import { splitServerName } from "../home/ServerMonitor";
import { useLastValue } from "../layout/useLastValue";

// 확인 대상의 서버 표시(이름 전체 또는 IP 등 앞부분)가 고른 서버와 같은지, 서버를 적지 않은 대상은 포털 서버 것
export function belongsTo(check: ServiceCheckDto, serverName: string, isPortalServer: boolean): boolean {
  if (!check.server) return isPortalServer;
  return serverName === check.server || serverName.startsWith(`${check.server} `);
}

// 정상은 초록, 장애는 빨강 점과 글자
function StatusMark({ up }: { up: boolean }) {
  return (
    <Group gap={6} wrap="nowrap">
      <Box w={8} h={8} style={{ borderRadius: "50%", flexShrink: 0, background: `var(--mantine-color-${up ? "green" : "red"}-6)` }} />
      <Text size="sm" fw={500} c={up ? "green.7" : "red.7"}>{up ? "정상" : "장애"}</Text>
    </Group>
  );
}

function checkInfo(check: ServiceCheckDto): string {
  if (!check.up) return check.message ?? "";
  const parts = [check.statusCode !== null ? `HTTP ${check.statusCode}` : "포트 연결됨"];
  if (check.responseMs !== null) parts.push(`${check.responseMs}ms`);
  return parts.join(" · ");
}

// 한 줄: 왼쪽 이름과 대상, 오른쪽 상태와 응답 정보 (좁은 화면에서는 아래로 내려감), 맨 오른쪽은 개발자용 메뉴
function CheckRow({ check, menu }: { check: ServiceCheckDto; menu?: ReactNode }) {
  return (
    <Group gap="xs" py={8} wrap="nowrap">
      <Group justify="space-between" gap="xs" wrap="wrap" style={{ flex: 1, minWidth: 0 }}>
        <Box style={{ minWidth: 0, flex: "1 1 200px" }}>
          <Text size="sm" fw={500} truncate>{check.name}</Text>
          <Text size="xs" c="dimmed" truncate>{check.target}</Text>
        </Box>
        <Group gap="md" wrap="nowrap">
          <Text size="xs" c="dimmed">{checkInfo(check)}</Text>
          <StatusMark up={check.up} />
        </Group>
      </Group>
      {menu}
    </Group>
  );
}

type Editing = { id: number | null; server: string; name: string; target: string };

const errorText = (error: Error, fallback: string) => (error instanceof ApiError ? error.message : fallback);

// 고른 서버의 애플리케이션 목록, 개발자는 추가·수정·삭제와 끌어서 순서 변경 가능
export function ApplicationSection({ apps, servers, current, canManage, renderSection }: {
  apps: ServiceCheckDto[];
  // 첫 번째는 포털 서버
  servers: ServerStatusDto[];
  current: ServerStatusDto | undefined;
  canManage: boolean;
  renderSection: (action: ReactNode, children: ReactNode) => ReactNode;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<ServiceCheckDto | null>(null);
  // 창이 닫히는 동안에도 제목·입력 내용 유지
  const editingShown = useLastValue(editing);
  const deletingShown = useLastValue(deleting);
  const [dragging, setDragging] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);

  const applied = async (status: ServiceStatusDto) => {
    // 먼저 출발한 정기 조회가 늦게 도착해 바꾼 목록을 덮지 않게 함
    await client.cancelQueries({ queryKey: SERVICES_KEY });
    client.setQueryData(SERVICES_KEY, status);
  };
  const save = useMutation({
    mutationFn: ({ id, ...value }: Editing) => {
      const request = { server: value.server || null, name: value.name.trim(), target: value.target.trim() };
      return id === null ? createMonitorTarget(request) : updateMonitorTarget(id, request);
    },
    onSuccess: async (status) => { await applied(status); setEditing(null); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteMonitorTarget(id),
    onSuccess: async (status) => { await applied(status); setDeleting(null); },
  });
  const move = useMutation({
    mutationFn: ({ id, targetId, after }: { id: number; targetId: number; after: boolean }) => moveMonitorTarget(id, targetId, after),
    // 놓자마자 화면부터 바꾸고 실패하면 되돌림
    onMutate: async ({ id, targetId, after }) => {
      await client.cancelQueries({ queryKey: SERVICES_KEY });
      const previous = client.getQueryData<ServiceStatusDto>(SERVICES_KEY);
      if (previous) client.setQueryData(SERVICES_KEY, { ...previous, apps: moveNextTo(previous.apps, id, targetId, after) });
      return { previous };
    },
    onSuccess: applied,
    onError: (_error, _value, context) => { if (context?.previous) client.setQueryData(SERVICES_KEY, context.previous); },
  });

  // 서버 표시 값: 포털 서버는 빈 값, 그 외는 IP(없으면 이름)
  const serverOptions = servers.map((server, index) => {
    const { title, address } = splitServerName(server.serverName);
    return { value: index === 0 ? "" : address ?? server.serverName, label: title, serverName: server.serverName };
  });
  const serverValue = (match: (serverName: string, isPortal: boolean) => boolean) =>
    serverOptions.find((option, index) => match(option.serverName, index === 0))?.value ?? "";

  const slotOf = (e: DragEvent<HTMLElement>) =>
    dropSlotAt(e.clientY, Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-drag-row]")).map((row) => row.getBoundingClientRect()));
  const drop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    const from = apps.findIndex((app) => app.id === dragging);
    const index = from >= 0 ? moveIndexOf(slotOf(e), from) : null;
    if (dragging !== null && index !== null) {
      const rest = apps.filter((app) => app.id !== dragging);
      const after = index === rest.length;
      move.mutate({ id: dragging, targetId: rest[after ? index - 1 : index].id, after });
    }
    setDragging(null);
    setSlot(null);
  };

  const addButton = canManage && (
    <Button variant="default" size="xs" onClick={() => {
      save.reset();
      setEditing({ id: null, server: serverValue((name) => name === current?.serverName), name: "", target: "" });
    }}>애플리케이션 추가</Button>
  );

  return (
    <>
      {renderSection(addButton, (
        <>
          {move.error && <Alert color="red" mb="sm">{errorText(move.error, "순서를 저장하지 못했습니다.")}</Alert>}
          {apps.length === 0 && <Text size="sm" c="dimmed">모니터링할 애플리케이션이 없습니다.</Text>}
          <Box
            onDragOver={(e) => { if (dragging === null) return; e.preventDefault(); setSlot(slotOf(e)); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(null); }}
            onDrop={(e) => { if (dragging !== null) drop(e); }}>
            {apps.map((app, index) => (
              <Box key={app.id} className="monitor-row" data-drag-row={canManage || undefined} draggable={canManage}
                style={{ cursor: canManage ? "grab" : undefined }}
                data-drop-position={slot === index ? "before" : slot === apps.length && index === apps.length - 1 ? "after" : undefined}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); setDragging(app.id); }}
                onDragEnd={() => { setDragging(null); setSlot(null); }}>
                <CheckRow check={app} menu={canManage && (
                  <Menu position="bottom-end" withinPortal>
                    <Menu.Target>
                      <ActionIcon variant="subtle" color="gray" aria-label={`${app.name} 메뉴`}>⋯</ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item onClick={() => {
                        save.reset();
                        setEditing({ id: app.id, name: app.name, target: app.target,
                          server: serverValue((name, isPortal) => belongsTo(app, name, isPortal)) });
                      }}>수정</Menu.Item>
                      <Menu.Item color="red" onClick={() => { remove.reset(); setDeleting(app); }}>삭제</Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                )} />
              </Box>
            ))}
          </Box>
        </>
      ))}

      <Modal opened={editing !== null} onClose={() => setEditing(null)} title={editingShown?.id === null ? "애플리케이션 추가" : "애플리케이션 수정"} centered>
        {editingShown && (
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(editingShown); }}>
            <Stack>
              {save.error && <Alert color="red">{errorText(save.error, "저장하지 못했습니다.")}</Alert>}
              <Select label="서버" data={serverOptions.map(({ value, label }) => ({ value, label }))} value={editingShown.server} allowDeselect={false}
                onChange={(server) => setEditing({ ...editingShown, server: server ?? "" })} />
              <TextInput label="이름" withAsterisk maxLength={100} value={editingShown.name} data-autofocus
                onChange={(e) => setEditing({ ...editingShown, name: e.currentTarget.value })} />
              <TextInput label="주소" withAsterisk placeholder="https://app.example.com" maxLength={300} value={editingShown.target}
                description="웹 주소 또는 호스트:포트 형식으로 입력해 주세요."
                onChange={(e) => setEditing({ ...editingShown, target: e.currentTarget.value })} />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setEditing(null)}>취소</Button>
                <Button type="submit" disabled={!editingShown.name.trim() || !editingShown.target.trim()} loading={save.isPending}>
                  {editingShown.id === null ? "추가" : "저장"}
                </Button>
              </Group>
            </Stack>
          </form>
        )}
      </Modal>

      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title="애플리케이션 삭제" centered>
        {remove.error && <Alert color="red" mb="sm">{errorText(remove.error, "삭제하지 못했습니다.")}</Alert>}
        <Text size="sm" mb="md">{deletingShown?.name}을(를) 모니터링 목록에서 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setDeleting(null)}>취소</Button>
          <Button variant="default" className="danger-button" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>삭제</Button>
        </Group>
      </Modal>
    </>
  );
}

function moveNextTo(apps: ServiceCheckDto[], id: number, targetId: number, after: boolean): ServiceCheckDto[] {
  const moved = apps.find((app) => app.id === id);
  if (!moved) return apps;
  const rest = apps.filter((app) => app.id !== id);
  rest.splice(rest.findIndex((app) => app.id === targetId) + (after ? 1 : 0), 0, moved);
  return rest;
}
