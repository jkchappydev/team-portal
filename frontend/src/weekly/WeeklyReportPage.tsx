import { useState } from "react";
import {
  ActionIcon, Alert, Badge, Box, Button, Group, Paper, Progress, ScrollArea, Stack, Table, Text, Title, UnstyledButton,
} from "@mantine/core";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { JOB_RANKS } from "../api/members";
import { listSpaces } from "../api/spaces";
import type { SpaceDto } from "../api/spaces";
import { getTeamWeeklyReport, sendWeeklyReportReminder } from "../api/weeklyReports";
import { WEEKLY_REPORT_REMINDERS_KEY } from "../notifications/useMarkDocumentRead";
import { showToast } from "../toast/toastStore";
import { useCurrentUser } from "../user/currentUser";
import type { MemberWeeklyReport, WeeklyReportItem } from "../api/weeklyReports";
import { listWorkStatuses } from "../api/workStatuses";
import type { WorkStatusDto } from "../api/workStatuses";
import { monthsOf } from "../home/thisWeek";
import { TYPE_LABELS } from "../workstatus/types";
import { addWeeks, currentWeek, formatStamp, weekDays, weekFromParam, weekRange, weekTitle } from "./week";

// 프로젝트를 고르지 않은 항목을 모으는 칸
const NO_PROJECT = 0;

function ChevronIcon({ left }: { left?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden><path d={left ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} /></svg>
  );
}

// 이번 주 한 일이 하나라도 있는 프로젝트만 열로 (사이드바 순서, 프로젝트 없는 항목은 맨 끝 "기타")
function projectColumns(members: MemberWeeklyReport[], spaces: SpaceDto[]): { id: number; name: string }[] {
  const used = new Set(members.flatMap((m) => m.done.map((d) => d.spaceId ?? NO_PROJECT)));
  const columns = spaces.filter((s) => used.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  if (used.has(NO_PROJECT)) columns.push({ id: NO_PROJECT, name: "기타" });
  return columns;
}

function ItemText({ item }: { item: WeeklyReportItem }) {
  return (
    <Text size="sm" lh={1.5}>
      {item.content}
      {item.progress !== null && item.progress < 100 && <Text span size="xs" c="dimmed" ml={4}>{item.progress}%</Text>}
    </Text>
  );
}

// 제출하지 않은 팀원 표시: 관리자에게는 마우스를 올리면 "알림 보내기" 버튼, 보낸 뒤에는 "알림 보냄"
function ReminderBadge({ member, week, canSend, selfId }: {
  member: MemberWeeklyReport; week: string; canSend: boolean; selfId: number | undefined;
}) {
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: () => sendWeeklyReportReminder(week, member.memberId),
    onSuccess: () => showToast(`${member.name}님에게 작성 요청 알림을 보냈습니다.`),
    onError: (error) => showToast(error instanceof ApiError ? error.message : "알림을 보내지 못했습니다."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["weeklyReport", "team", week] });
      // 본인에게 보낸 경우(개발자 확인용) 종의 빨간 점이 바로 뜨도록 다시 불러옴 (다른 팀원은 종의 30초 주기 조회로 받음)
      if (member.memberId === selfId) void queryClient.invalidateQueries({ queryKey: WEEKLY_REPORT_REMINDERS_KEY });
    },
  });
  const label = member.status === "DRAFT" ? "작성 중" : "미제출";
  // 오늘 보냈으면 내일까지 "알림 보냄", 전에 보낸 적이 있으면 마지막으로 보낸 시각을 마우스 설명으로
  const lastSent = member.remindedAt ? `마지막 알림 ${formatStamp(member.remindedAt)}` : undefined;
  if (canSend && member.remindedToday) {
    return <span className="wr-nudge" data-sent role="status" title={`${lastSent} · 내일 다시 보낼 수 있습니다`}>알림 보냄</span>;
  }
  if (canSend) {
    return (
      <button type="button" className="wr-nudge" data-draft={member.status === "DRAFT" || undefined}
        disabled={send.isPending} onClick={() => send.mutate()} title={lastSent}
        aria-label={`${label}, ${member.name}에게 작성 알림 보내기`}>
        <span className="wr-nudge-off">{label}</span><span className="wr-nudge-on">알림 보내기</span>
      </button>
    );
  }
  // 보낼 수 없는 경우(관리자가 아님·본인·아직 오지 않은 주)도 버튼과 같은 크기의 표시만
  return <span className="wr-nudge" data-draft={member.status === "DRAFT" || undefined}>{label}</span>;
}

// 팀원 이름 아래 그 주 근무 상황 ("12.3 연차")
function workLine(statuses: WorkStatusDto[]): string {
  return statuses.map((s) => {
    const [, sm, sd] = s.startDate.split("-").map(Number);
    const [, em, ed] = s.endDate.split("-").map(Number);
    const range = s.startDate === s.endDate ? `${sm}.${sd}` : `${sm}.${sd} – ${em}.${ed}`;
    return `${range} ${TYPE_LABELS[s.type]}`;
  }).join(", ");
}

// 주간업무보고 모아보기: 팀원별로 이번 주 한 일(프로젝트 열), 지난주 계획 달성, 다음 주 계획, 이슈·요청
export function WeeklyReportPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const week = weekFromParam(params.get("week"));
  const [selected, setSelected] = useState<number | null>(null);
  const { user } = useCurrentUser();
  const team = useQuery({ queryKey: ["weeklyReport", "team", week], queryFn: () => getTeamWeeklyReport(week) });
  const { data: spaces = [] } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  const days = weekDays(week);
  // 근무 상황표와 같은 조회 키 (화면을 오가도 다시 받지 않음)
  const statusQueries = useQueries({
    queries: monthsOf(days).map(({ year, month }) => ({
      queryKey: ["workStatuses", year, month],
      queryFn: () => listWorkStatuses(year, month),
    })),
  });
  const monday = days[0].date;
  const friday = days[4].date;
  const statuses = [...new Map(statusQueries.flatMap((q) => q.data ?? []).map((s) => [s.id, s])).values()]
    .filter((s) => s.startDate <= friday && monday <= s.endDate);
  const members = team.data?.members ?? [];
  const columns = projectColumns(members, spaces);
  const submitted = members.filter((m) => m.status === "SUBMITTED").length;
  const issues = members.filter((m) => m.issue);
  const spaceName = (id: number | null) => spaces.find((s) => s.id === id)?.name ?? "기타";
  const goWeek = (next: string) => {
    setSelected(null);
    navigate(next === currentWeek() ? "/weekly-report" : `/weekly-report?week=${next}`);
  };
  const border = "1px solid var(--mantine-color-default-border)";

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <Group gap="sm" wrap="wrap">
          <Title order={1} fz={24} fw={700}>주간업무 모아보기</Title>
          {/* 화살표는 양 끝에 두고, 좁은 화면에서는 가운데 주 이름과 날짜만 줄바꿈 */}
          <Group gap={6} wrap="nowrap">
            <ActionIcon variant="default" size={32} aria-label="지난주" onClick={() => goWeek(addWeeks(week, -1))}><ChevronIcon left /></ActionIcon>
            <Group gap={6} wrap="wrap" style={{ rowGap: 0, minWidth: 0 }}>
              <Text fw={600}>{weekTitle(week, true)}</Text>
              <Text size="sm" c="dimmed">{weekRange(week, false)}</Text>
            </Group>
            <ActionIcon variant="default" size={32} aria-label="다음 주" onClick={() => goWeek(addWeeks(week, 1))}><ChevronIcon /></ActionIcon>
          </Group>
        </Group>
        <Button component={Link} to={`/weekly-report/write?week=${week}`} variant="default">작성하기</Button>
      </Group>

      {team.isError && <Alert color="red">주간업무를 불러오지 못했습니다.</Alert>}

      <Paper withBorder radius={10} px={18} py={12}>
        <Group gap={10}>
          <Text size="sm" c="dimmed">제출</Text>
          <Progress w={96} size={6} color="green" value={members.length ? (submitted / members.length) * 100 : 0}
            aria-label={`${members.length}명 중 ${submitted}명 제출`} />
          <Text size="sm" fw={700} style={{ fontVariantNumeric: "tabular-nums" }}>{submitted} / {members.length}</Text>
        </Group>
      </Paper>

      <Paper withBorder radius={10} className="wr-team-wrap" style={{ overflow: "hidden" }}>
        <ScrollArea type="auto">
          {/* 팀원 열은 왼쪽, 지난주·다음 주 계획 열은 오른쪽에 고정하고 프로젝트 열만 가로로 스크롤 */}
          <Table withColumnBorders verticalSpacing={8} horizontalSpacing={10} className="wr-team-table"
            style={{ minWidth: 544 + Math.max(columns.length, 1) * 200 }}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={168} rowSpan={2} className="wr-pin-left" style={{ verticalAlign: "bottom" }}>팀원</Table.Th>
                <Table.Th colSpan={Math.max(columns.length, 1)}>프로젝트별 이번 주 한 일</Table.Th>
                <Table.Th w={96} rowSpan={2} ta="center" className="wr-pin-carry" style={{ verticalAlign: "bottom" }}>지난주 계획</Table.Th>
                <Table.Th w={280} rowSpan={2} className="wr-pin-plan" style={{ verticalAlign: "bottom" }}>다음 주 계획</Table.Th>
              </Table.Tr>
              <Table.Tr>
                {columns.length === 0 ? <Table.Th fw={400} c="dimmed">아직 적은 일이 없습니다.</Table.Th> : columns.map((c) => (
                  <Table.Th key={c.id} p={0} w={200}>
                    {/* 누르면 그 프로젝트 칸과 계획 태그를 강조 */}
                    <UnstyledButton w="100%" px={10} py={8} fz="xs" fw={selected === c.id ? 700 : 600} ta="center"
                      aria-pressed={selected === c.id} onClick={() => setSelected(selected === c.id ? null : c.id)}
                      bg={selected === c.id ? "var(--mantine-color-default-border)" : undefined}>{c.name}</UnstyledButton>
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {members.map((m) => {
                const work = workLine(statuses.filter((s) => s.memberId === m.memberId));
                const rate = m.previousPlanCount ? m.previousPlanDone / m.previousPlanCount : 1;
                return (
                  <Table.Tr key={m.memberId} style={{ verticalAlign: "top" }}>
                    <Table.Td className="wr-pin-left">
                      {/* 이름·직급은 줄바꿈하지 않고, 칸이 좁으면 배지만 다음 줄로 */}
                      <Group gap={6} wrap="wrap" style={{ rowGap: 4 }}>
                        <Group gap={6} wrap="nowrap" style={{ whiteSpace: "nowrap" }}>
                          <Text size="sm" fw={600}>{m.name}</Text>
                          {m.jobRank && <Text size="xs" c="dimmed">{JOB_RANKS.find((r) => r.value === m.jobRank)?.label}</Text>}
                          {m.memberState !== "ACTIVE" && (
                            <Badge size="sm" radius="sm" variant="light" color="gray" fw={500} style={{ textTransform: "none" }}>
                              {m.memberState === "DELETED" ? "퇴사" : "비활성"}
                            </Badge>
                          )}
                        </Group>
                        {m.status !== "SUBMITTED" && (
                          <ReminderBadge member={m} week={week} selfId={user?.id} canSend={!!user?.admin && m.memberState === "ACTIVE" && (m.memberId !== user.id || !!user.developer)
                            && week <= currentWeek()} />
                        )}
                      </Group>
                      {work && <Text size="xs" c="dimmed">{work}</Text>}
                    </Table.Td>
                    {columns.length === 0 ? <Table.Td /> : columns.map((c) => (
                      <Table.Td key={c.id} bg={selected === c.id ? "var(--mantine-color-default-hover)" : undefined}>
                        <Stack gap={4}>
                          {m.done.filter((d) => (d.spaceId ?? NO_PROJECT) === c.id).map((d, i) => <ItemText key={i} item={d} />)}
                        </Stack>
                      </Table.Td>
                    ))}
                    <Table.Td ta="center" className="wr-pin-carry" style={{ verticalAlign: "middle", fontVariantNumeric: "tabular-nums" }}
                      c={m.previousPlanCount === 0 ? "dimmed" : rate < 0.5 ? "red.8" : undefined}>
                      {m.previousPlanCount === 0 ? "–" : `${m.previousPlanDone} / ${m.previousPlanCount}`}
                    </Table.Td>
                    <Table.Td className="wr-pin-plan">
                      <Stack gap={4}>
                        {m.plan.map((p, i) => (
                          <Text key={i} component="div" size="sm" lh={1.5}>
                            <Badge size="sm" radius="sm" mr={6} fw={500} style={{ textTransform: "none", verticalAlign: 1 }}
                              variant={selected !== null && (p.spaceId ?? NO_PROJECT) === selected ? "filled" : "default"}
                              color={selected !== null && (p.spaceId ?? NO_PROJECT) === selected ? "dark" : undefined}>
                              {spaceName(p.spaceId)}
                            </Badge>
                            {p.content}
                          </Text>
                        ))}
                      </Stack>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Paper>

      <Paper withBorder radius={10} px={18} py={16} component="section" aria-label="이슈 · 요청">
        <Title order={2} fz={15} fw={600} mb={6}>
          이슈 · 요청 <Text span size="sm" c="dimmed" fw={400} ml={4}>{issues.length}건</Text>
        </Title>
        {issues.length === 0 ? <Text size="sm" c="dimmed">이번 주 이슈·요청이 없습니다.</Text> : (
          <Box component="ul" m={0} p={0} style={{ listStyle: "none" }}>
            {issues.map((m, i) => (
              <Group key={m.memberId} component="li" gap={8} wrap="nowrap" align="flex-start" py={8}
                style={{ borderBottom: i < issues.length - 1 ? border : undefined }}>
                <Badge variant="default" radius="sm" size="sm" fw={500} style={{ flexShrink: 0, textTransform: "none" }}>{m.name}</Badge>
                <Text size="sm" style={{ whiteSpace: "pre-wrap", wordBreak: "keep-all", overflowWrap: "anywhere" }}>{m.issue}</Text>
              </Group>
            ))}
          </Box>
        )}
      </Paper>
    </Stack>
  );
}
