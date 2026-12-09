import { useEffect, useRef, useState } from "react";
import {
  ActionIcon, Alert, Badge, Box, Button, Checkbox, Group, Paper, Progress, Stack, Table, Text, Title, UnstyledButton,
} from "@mantine/core";
import { ToneBadge } from "../members/RankBadge";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { JOB_RANKS } from "../api/members";
import { listSpaces } from "../api/spaces";
import type { SpaceDto } from "../api/spaces";
import { getTeamWeeklyReport } from "../api/weeklyReports";
import type { MemberWeeklyReport, WeeklyReportItem } from "../api/weeklyReports";
import { listWorkStatuses } from "../api/workStatuses";
import type { WorkStatusDto } from "../api/workStatuses";
import { monthsOf } from "../home/thisWeek";
import { TYPE_LABELS } from "../workstatus/types";
import { ChevronLineIcon } from "../documents/DefaultIcons";
import { SPACE_SECTIONS, sectionOf } from "../documents/spaceKind";
import { WeekPicker } from "./WeekPicker";
import { useActiveTeam } from "../useActiveTeam";
import { addWeeks, currentWeek, weekDays, weekFromParam, weekRange, weekTitle } from "./week";
import { PageTitle } from "../layout/PageTitle";

// 표 열 폭: 고정 열(팀원 180 · 지난주 진행 사항 136 · 다음 주 진행 예정 사항 320)과 프로젝트 열 하나 (index.css .wr-pin-* 와 같은 값)
const PIN_LEFT_WIDTH = 180;
const PIN_RIGHT_WIDTH = 136 + 320;
const PINNED_WIDTH = PIN_LEFT_WIDTH + PIN_RIGHT_WIDTH;
const PROJECT_COL_WIDTH = 220;
// 표 영역이 이 폭 이하면 오른쪽 고정을 풂 (index.css @container 기준과 같은 값)
const PIN_BREAKPOINT = 860;

// 머리글 아래 막대 자리 줄 높이 (index.css .wr-hbar-row 와 같은 값)
const HBAR_HEIGHT = 6;
// 막대 양 끝과 고정 열 경계선 사이 간격
const HBAR_GAP = 4;

// 표 가로 스크롤: 표 자체 막대는 숨기고 머리글 바로 아래 별도 막대와 서로 스크롤 위치를 맞춤 (시안처럼 프로젝트 열 아래에만 막대)
function useProjectScroll(tableWidth: number) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLTableSectionElement>(null);
  const [wrapWidth, setWrapWidth] = useState(0);
  const [headHeight, setHeadHeight] = useState(0);
  useEffect(() => {
    const wrap = wrapRef.current;
    const head = headRef.current;
    if (!wrap || !head) return;
    const observer = new ResizeObserver(() => {
      setWrapWidth(wrap.clientWidth);
      setHeadHeight(head.getBoundingClientRect().height); // 소수점까지 (정수로 반올림하면 막대가 줄을 살짝 덮음)
    });
    observer.observe(wrap);
    observer.observe(head);
    return () => observer.disconnect();
  }, []);
  // 지금 사용자가 움직이는 쪽(휠·터치·끌기를 받은 쪽)만 다른 쪽을 맞춤. 따라 움직인 쪽의 scroll 이벤트는 무시
  // (예전엔 되돌아오는 이벤트 하나만 건너뛰어, 연속 스크롤 중 늦게 온 이벤트가 표를 한 박자 앞 위치로 끌어당겨 끝으로 갈수록 더 굴려야 했음)
  const driver = useRef<"view" | "bar">("view");
  const follow = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (!from || !to) return;
    const fromMax = from.scrollWidth - from.clientWidth;
    const toMax = to.scrollWidth - to.clientWidth;
    // 두 막대의 움직일 수 있는 거리가 조금 달라도 비율로 맞춤
    const next = fromMax > 0 ? (from.scrollLeft / fromMax) * toMax : 0;
    if (Math.abs(to.scrollLeft - next) >= 0.5) to.scrollLeft = next;
  };
  return {
    wrapRef, viewRef, barRef, headRef,
    // 막대는 머리글 맨 아래 막대 자리 줄에 (그 줄 안쪽 아래선 1px 위)
    barTop: headHeight - HBAR_HEIGHT - 1,
    pinned: wrapWidth > PIN_BREAKPOINT,
    overflow: tableWidth > wrapWidth,
    onViewScroll: () => { if (driver.current === "view") follow(viewRef.current, barRef.current); },
    onBarScroll: () => { if (driver.current === "bar") follow(barRef.current, viewRef.current); },
    // 입력을 받은 쪽을 기준으로 (표는 휠·터치·키보드, 막대는 끌기·휠)
    onViewInput: () => { driver.current = "view"; },
    onBarInput: () => { driver.current = "bar"; },
  };
}
// 숨긴 프로젝트 열 (이 브라우저에만 기억)
const HIDDEN_KEY = "weeklyReport.hiddenProjects";
function loadHidden(): number[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
  } catch {
    return [];
  }
}

// 필터 체크박스: 제출 줄과 같은 글자 크기, 상자와 글자 세로 가운데
const checkboxStyles = { body: { alignItems: "center" }, label: { fontSize: 14, lineHeight: "20px" } };

// 프로젝트를 고르지 않은 항목을 모으는 칸
const NO_PROJECT = 0;

// 항목이 들어갈 열: 프로젝트 열이 없는 공간(페이지 등)은 기타
function columnOf(spaceId: number | null, ids: Set<number>): number {
  return spaceId !== null && ids.has(spaceId) ? spaceId : NO_PROJECT;
}


// 사이드바의 내부·외부 프로젝트를 모두 열로 (사이드바 순서: 내부 → 외부, 각 구분 안은 사이드바 순서), 페이지로 만든 공간은 빼고, 프로젝트 없는 항목(페이지에 적은 항목 포함)은 맨 끝 "기타"
function projectColumns(members: MemberWeeklyReport[], spaces: SpaceDto[]): { id: number; name: string }[] {
  const columns = SPACE_SECTIONS.flatMap(({ value }) => spaces.filter((s) => s.kind === "PROJECT" && sectionOf(s) === value))
    .map((s) => ({ id: s.id, name: s.name }));
  const ids = new Set(columns.map((c) => c.id));
  if (members.some((m) => m.done.some((d) => columnOf(d.spaceId, ids) === NO_PROJECT))) columns.push({ id: NO_PROJECT, name: "기타" });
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

// 팀원 이름 아래 그 주 근무 상황 ("12.3 연차")
function workLine(statuses: WorkStatusDto[]): string {
  return statuses.map((s) => {
    const [, sm, sd] = s.startDate.split("-").map(Number);
    const [, em, ed] = s.endDate.split("-").map(Number);
    const range = s.startDate === s.endDate ? `${sm}.${sd}` : `${sm}.${sd} – ${em}.${ed}`;
    return `${range} ${TYPE_LABELS[s.type]}`;
  }).join(", ");
}

// 주간 업무보고 모아보기: 팀원별로 이번 주 한 일(프로젝트 열), 지난주 계획 달성, 다음 주 계획, 이슈·요청
export function WeeklyReportPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const week = weekFromParam(params.get("week"));
  const [selected, setSelected] = useState<number | null>(null);
  const [hidden, setHidden] = useState<number[]>(loadHidden);
  const toggleColumn = (id: number) => {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    if (selected === id) setSelected(null);
  };
  // 전부 보이면 모두 숨기고, 아니면 모두 보이게
  const toggleAll = (hideAll: boolean) => {
    const next = hideAll ? allColumns.map((c) => c.id) : [];
    setHidden(next);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    if (hideAll) setSelected(null);
  };
  // 팀 전용: 고른 팀이 바뀌면 다시 받음 (팀은 요청 머리글로 감)
  const activeTeam = useActiveTeam();
  const team = useQuery({ queryKey: ["weeklyReport", "team", week, activeTeam], queryFn: () => getTeamWeeklyReport(week) });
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
  const allColumns = projectColumns(members, spaces);
  // 체크를 푼 프로젝트는 이번 주 진행 사항 열에서 숨김
  const projectIds = new Set(allColumns.map((c) => c.id));
  const columns = allColumns.filter((c) => !hidden.includes(c.id));
  const tableWidth = PINNED_WIDTH + Math.max(columns.length, 1) * PROJECT_COL_WIDTH;
  const { wrapRef, viewRef, barRef, headRef, barTop, pinned, overflow, onViewScroll, onBarScroll, onViewInput, onBarInput } = useProjectScroll(tableWidth);
  // 가로 스크롤이 되면 머리글 아래에 막대 자리 줄이 하나 더 생김
  const headRows = overflow ? 3 : 2;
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
        <Group gap="sm" wrap="wrap" className="page-header">
          <PageTitle>주간 업무</PageTitle>
          {/* 근무 상황표 월 이동과 같은 모양: 테두리 없는 화살표와 큰 주 이름, 좁은 화면에서는 주 이름만 줄바꿈 */}
          <Group gap={4} wrap="nowrap">
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="지난주" onClick={() => goWeek(addWeeks(week, -1))}>
              <ChevronLineIcon direction="left" size={18} />
            </ActionIcon>
            {/* 주 이름을 누르면 달력에서 특정 주를 고르거나 이번 주로 이동 */}
            <WeekPicker week={week} onSelect={goWeek}>
              <Group gap={8} wrap="wrap" align="baseline" style={{ rowGap: 0, minWidth: 0 }}>
                {/* 두 달에 걸친 주는 " · " 앞뒤에서만 줄바꿈 (한 주차 이름 안에서는 끊지 않음) */}
                <Title order={3} style={{ fontVariantNumeric: "tabular-nums" }}>
                  {weekTitle(week, true).split(" · ").map((part, i) => (
                    <span key={i}>{i > 0 && " · "}<span style={{ whiteSpace: "nowrap" }}>{part}</span></span>
                  ))}
                </Title>
                <Text size="sm" c="dimmed">{weekRange(week, false)}</Text>
              </Group>
            </WeekPicker>
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="다음 주" onClick={() => goWeek(addWeeks(week, 1))}>
              <ChevronLineIcon direction="right" size={18} />
            </ActionIcon>
          </Group>
        </Group>
        <Button component={Link} to={`/weekly-report/write?week=${week}`}>주간 업무 작성하기</Button>
      </Group>

      {team.isError && <Alert color="red">주간 업무를 불러오지 못했습니다.</Alert>}

      <Paper withBorder radius={10} px={18} py={12}>
        <Group gap={10}>
          <Text size="sm" c="dimmed">제출</Text>
          <Progress w={96} size={6} color="green" value={members.length ? (submitted / members.length) * 100 : 0}
            aria-label={`${members.length}명 중 ${submitted}명 제출`} />
          <Text size="sm" fw={700} style={{ fontVariantNumeric: "tabular-nums" }}>{submitted} / {members.length}</Text>
        </Group>
      </Paper>

      {allColumns.length > 0 && (
        <Paper withBorder radius={10} px={18} py={12}>
          {/* 제출 줄과 같은 글자 크기, 이름표와 목록 사이는 항목 사이보다 넓게 */}
          <Group gap={24} wrap="nowrap" align="flex-start">
            <Text size="sm" c="dimmed" lh="20px" style={{ flexShrink: 0 }}>프로젝트</Text>
            <Group gap={8} wrap="wrap" style={{ columnGap: 20 }}>
              {/* 전체: 모두 보일 때만 체크, 누르면 모두 숨김(전부 보일 때) 또는 모두 보임(하나라도 숨겼을 때) */}
              <Group gap={20} wrap="nowrap">
                <Checkbox size="xs" label="전체" checked={columns.length === allColumns.length}
                  onChange={() => toggleAll(columns.length === allColumns.length)} styles={checkboxStyles} />
                <Box w={1} h={14} bg="var(--mantine-color-default-border)" aria-hidden />
              </Group>
              {allColumns.map((c) => (
                <Checkbox key={c.id} size="xs" label={c.name} styles={checkboxStyles} checked={!hidden.includes(c.id)} onChange={() => toggleColumn(c.id)} />
              ))}
            </Group>
          </Group>
        </Paper>
      )}

      <Paper ref={wrapRef} withBorder radius={10} className="wr-team-wrap" style={{ overflow: "hidden", position: "relative" }}>
        {/* 표 자체 스크롤 막대는 숨기고, 머리글 바로 아래 막대(프로젝트 열 아래에만)와 스크롤 위치를 맞춤 */}
        <div ref={viewRef} className="wr-team-scroll" onScroll={onViewScroll}
          onWheel={onViewInput} onTouchStart={onViewInput} onPointerDown={onViewInput} onKeyDown={onViewInput} onFocus={onViewInput}>
          {/* 팀원 열은 왼쪽, 지난주·다음 주 계획 열은 오른쪽에 고정하고 프로젝트 열만 가로로 스크롤 */}
          <Table withColumnBorders verticalSpacing={10} horizontalSpacing={12} className="wr-team-table"
            style={{ minWidth: tableWidth }}>
            <Table.Thead ref={headRef}>
              <Table.Tr>
                <Table.Th w={180} rowSpan={headRows} className="wr-pin-left" style={{ verticalAlign: "bottom" }}>팀원</Table.Th>
                {/* 묶음 제목은 가로로 스크롤해도 팀원 열 바로 오른쪽에 붙어 있게 (index.css .wr-group-title) */}
                <Table.Th colSpan={Math.max(columns.length, 1)}><span className="wr-group-title">프로젝트 - 이번 주 진행 사항</span></Table.Th>
                <Table.Th w={136} rowSpan={headRows} ta="center" className="wr-pin-carry" style={{ verticalAlign: "bottom" }}>지난주 진행 사항</Table.Th>
                <Table.Th w={320} rowSpan={headRows} className="wr-pin-plan" style={{ verticalAlign: "bottom" }}>다음 주 진행 예정 사항</Table.Th>
              </Table.Tr>
              <Table.Tr>
                {columns.length === 0 ? <Table.Th fw={400} c="dimmed">{allColumns.length === 0 ? "등록된 프로젝트가 없습니다." : "선택된 프로젝트가 없습니다."}</Table.Th> : columns.map((c) => (
                  <Table.Th key={c.id} p={0} w={PROJECT_COL_WIDTH}>
                    {/* 누르면 그 프로젝트 칸과 계획 태그를 강조 */}
                    {/* 마우스로 누를 때는 포커스를 주지 않아(Shift+클릭이면 브라우저가 키보드 조작으로 보고 테두리를 그림) 테두리 없음, Tab 이동 때만 칸 안쪽 테두리 (index.css .wr-col-head) */}
                    <UnstyledButton className="wr-col-head" w="100%" px={10} py={8} fz="xs" fw={selected === c.id ? 700 : 600} ta="center"
                      aria-pressed={selected === c.id} onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setSelected(selected === c.id ? null : c.id)}
                      bg={selected === c.id ? "var(--mantine-color-default-border)" : undefined}>{c.name}</UnstyledButton>
                  </Table.Th>
                ))}
              </Table.Tr>
              {overflow && (
                // 가로 스크롤 막대 자리: 프로젝트 이름 칸 아래 머리글 안에 한 줄 (막대는 표 밖에서 이 줄 위에 얹음, 고정 열 머리글은 이 줄까지 세로로 걸침)
                <Table.Tr className="wr-hbar-row" aria-hidden>
                  <Table.Th colSpan={Math.max(columns.length, 1)} />
                </Table.Tr>
              )}
            </Table.Thead>
            <Table.Tbody>
              {members.map((m) => {
                const work = workLine(statuses.filter((s) => s.memberId === m.memberId));
                const rate = m.previousPlanCount ? m.previousPlanDone / m.previousPlanCount : 1;
                return (
                  <Table.Tr key={m.memberId} style={{ verticalAlign: "top" }}>
                    <Table.Td className="wr-pin-left">
                      {/* 이름·직급은 줄바꿈하지 않음 */}
                      <Group gap={6} wrap="nowrap" style={{ whiteSpace: "nowrap" }}>
                        <Text size="sm" fw={600}>{m.name}</Text>
                        {m.jobRank && <Text size="xs" c="dimmed">{JOB_RANKS.find((r) => r.value === m.jobRank)?.label}</Text>}
                      </Group>
                      {work && <Text size="xs" c="dimmed">{work}</Text>}
                    </Table.Td>
                    {columns.length === 0 ? <Table.Td /> : columns.map((c) => (
                      <Table.Td key={c.id} bg={selected === c.id ? "var(--mantine-color-default-hover)" : undefined}>
                        <Stack gap={4}>
                          {m.done.filter((d) => columnOf(d.spaceId, projectIds) === c.id).map((d, i) => <ItemText key={i} item={d} />)}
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
                              variant={selected !== null && columnOf(p.spaceId, projectIds) === selected ? "filled" : "default"}
                              // 고른 프로젝트가 아니면 다른 라벨과 같은 회색 톤 배지
                              className={selected !== null && columnOf(p.spaceId, projectIds) === selected ? undefined : "tone-badge"} data-tone="gray"
                              color={selected !== null && columnOf(p.spaceId, projectIds) === selected ? "dark" : undefined}>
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
        </div>
        {overflow && (
          // 움직이는 열 범위에만: 왼쪽 팀원 열은 늘 고정, 오른쪽 두 열은 고정일 때만 뺌 (좁은 화면은 오른쪽 고정이 풀려 같이 움직임)
          <div ref={barRef} className="wr-team-hbar" onScroll={onBarScroll} onPointerDown={onBarInput} onWheel={onBarInput} onTouchStart={onBarInput} aria-hidden
            // 양 끝을 고정 열 경계선에서 조금 띄움 (붙어 있으면 끝까지 스크롤했을 때 손잡이가 경계선과 겹쳐 선이 두꺼워 보임)
            style={{ top: barTop, left: PIN_LEFT_WIDTH + HBAR_GAP, right: (pinned ? PIN_RIGHT_WIDTH : 0) + HBAR_GAP }}>
            <div style={{ width: tableWidth - (pinned ? PINNED_WIDTH : PIN_LEFT_WIDTH), height: 1 }} />
          </div>
        )}
      </Paper>

      <Paper withBorder radius={10} px={18} py={16} component="section" aria-label="이슈 · 요청">
        <Title order={2} fz={15} fw={600} mb={6}>
          이슈 · 요청 <Text span size="sm" c="dimmed" fw={400} ml={4}>{issues.length}건</Text>
        </Title>
        {issues.length === 0 ? <Text size="sm" c="dimmed">이슈·요청이 없습니다.</Text> : (
          <Box component="ul" m={0} p={0} style={{ listStyle: "none" }}>
            {issues.map((m, i) => (
              <Group key={m.memberId} component="li" gap={8} wrap="nowrap" align="flex-start" py={8}
                style={{ borderBottom: i < issues.length - 1 ? border : undefined }}>
                <ToneBadge tone="gray" style={{ flexShrink: 0 }}>{m.name}</ToneBadge>
                <Text size="sm" style={{ whiteSpace: "pre-wrap", wordBreak: "keep-all", overflowWrap: "anywhere" }}>{m.issue}</Text>
              </Group>
            ))}
          </Box>
        )}
      </Paper>
    </Stack>
  );
}
