import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "@mantine/hooks";
import { ActionIcon, Alert, Badge, Box, Button, Checkbox, Collapse, Group, Paper, Progress, Skeleton, Stack, Table, Text, Title, UnstyledButton } from "@mantine/core";
import { RankBadge, ToneBadge } from "../members/RankBadge";
import { useMemberReorder } from "../members/useMemberReorder";
import { useCurrentUser } from "../user/currentUser";
import { useReorderAnimation } from "../layout/reorderAnimation";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { listSpaces } from "../api/spaces";
import type { SpaceDto, SpaceSection } from "../api/spaces";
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
import { ItemContent, ItemProgressBadge } from "./ItemContent";
import { PageGate } from "../layout/PageGate";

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

// 팀원 표를 받는 동안 보여 줄 자리 표시 줄 수
const SKELETON_MEMBERS = 5;

// 표 가로 스크롤: 표 자체 막대는 숨기고 머리글 바로 아래 별도 막대와 서로 스크롤 위치를 맞춤 (시안처럼 프로젝트 열 아래에만 막대)
function useProjectScroll(tableWidth: number) {
  // 로딩 표시(PageGate)가 끝난 뒤나 화면 폭이 바뀐 뒤 표가 나타나도 크기를 재도록 요소를 상태로 받음
  const [wrap, wrapRef] = useState<HTMLDivElement | null>(null);
  const [head, headRef] = useState<HTMLTableSectionElement | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [wrapWidth, setWrapWidth] = useState(0);
  const [headHeight, setHeadHeight] = useState(0);
  useEffect(() => {
    if (!wrap || !head) return;
    const observer = new ResizeObserver(() => {
      setWrapWidth(wrap.clientWidth);
      setHeadHeight(head.getBoundingClientRect().height); // 소수점까지 (정수로 반올림하면 막대가 줄을 살짝 덮음)
    });
    observer.observe(wrap);
    observer.observe(head);
    return () => observer.disconnect();
  }, [wrap, head]);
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
// 묶음 체크 상자: 이름을 조금 굵게 해 아래 프로젝트와 구분
const groupCheckboxStyles = { ...checkboxStyles, label: { ...checkboxStyles.label, fontWeight: 600 } };

// 프로젝트를 고르지 않은 항목을 모으는 칸
const NO_PROJECT = 0;

// 항목이 들어갈 열: 프로젝트 열이 없는 공간(페이지 등)은 기타
function columnOf(spaceId: number | null, ids: Set<number>): number {
  return spaceId !== null && ids.has(spaceId) ? spaceId : NO_PROJECT;
}


// 사이드바의 내부·외부 프로젝트를 모두 열로 (사이드바 순서: 내부 → 외부, 각 구분 안은 사이드바 순서), 페이지로 만든 공간은 빼고, 프로젝트 없는 항목(작성 화면에서 기타를 고른 항목, 페이지에 적은 항목 포함)은 항상 맨 끝 "기타" 열
function projectColumns(spaces: SpaceDto[]): { id: number; name: string; section: SpaceSection | null }[] {
  const columns = SPACE_SECTIONS.flatMap(({ value }) => spaces.filter((s) => s.kind === "PROJECT" && sectionOf(s) === value))
    .map((s) => ({ id: s.id, name: s.name, section: sectionOf(s) }));
  return [...columns, { id: NO_PROJECT, name: "기타", section: null }];
}

// 프로젝트 칸 업무 한 줄: 앞에 진행 상태 배지(메인 이번 주 주간 업무와 같음), 내용이 여러 줄이면 첫 줄 내용 시작 위치에 맞춰 이어짐
// 한글은 단어 단위로 줄바꿈하고(keep-all), 긴 영문·주소는 칸을 넘지 않게 아무 곳에서나 줄바꿈
function ItemText({ item }: { item: WeeklyReportItem }) {
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <ItemProgressBadge progress={item.progress} />
      <Text size="sm" lh="20px" style={{ wordBreak: "keep-all", overflowWrap: "anywhere", minWidth: 0 }}>
        <ItemContent item={item} />
        {item.progress !== null && item.progress < 100 && <Text span size="xs" c="dimmed" ml={4}>{item.progress}%</Text>}
      </Text>
    </Group>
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

// 좁은 화면 항목 한 줄: 굵은 프로젝트 이름 + 내용 (위 흐린 라벨과 구분)
function MobileItem({ project, item, showProgress }: { project: string; item: WeeklyReportItem; showProgress: boolean }) {
  return (
    <Group gap={8} wrap="nowrap" align="flex-start">
      <Text size="sm" lh="20px" fw={500} style={{ flexShrink: 0 }}>{project}</Text>
      {showProgress && <ItemProgressBadge progress={item.progress} />}
      <Text size="sm" lh="20px" style={{ wordBreak: "keep-all", overflowWrap: "anywhere", minWidth: 0 }}>
        <ItemContent item={item} />
        {showProgress && item.progress !== null && item.progress < 100 && <Text span size="xs" c="dimmed" ml={4}>{item.progress}%</Text>}
      </Text>
    </Group>
  );
}

// 좁은 화면 팀원 한 사람: 이름·직급·근무 상황, 오른쪽에 지난주 진행 사항, 아래로 이번 주 진행 사항과 다음 주 진행 예정 사항
function MobileMember({ member: m, work, done, projectName }: {
  member: MemberWeeklyReport;
  work: string;
  done: WeeklyReportItem[];
  projectName: (item: WeeklyReportItem) => string;
}) {
  const rate = m.previousPlanCount ? m.previousPlanDone / m.previousPlanCount : 1;
  const empty = done.length === 0 && m.plan.length === 0;
  return (
    <Box component="li" px={16} py={12} className="wr-mobile-member">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap={12}>
        <Box style={{ minWidth: 0 }}>
          <Group gap={6} wrap="nowrap">
            <Text size="sm" fw={600}>{m.name}</Text>
            {m.jobRank && <RankBadge rank={m.jobRank} />}
          </Group>
          {work && <Text size="xs" c="dimmed" mt={2}>비고: {work}</Text>}
        </Box>
        {m.previousPlanCount > 0 && (
          <Text size="xs" c={rate < 0.5 ? "red.8" : "dimmed"} style={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}
            aria-label={`지난주 진행 사항 ${m.previousPlanDone} / ${m.previousPlanCount}`}>
            지난주 {m.previousPlanDone} / {m.previousPlanCount}
          </Text>
        )}
      </Group>
      {!empty && (
        <Stack gap={12} mt={8}>
          {done.length > 0 && (
            <Stack gap={4}>
              <Text size="xs" c="dimmed">이번 주 진행 사항</Text>
              {done.map((d, i) => <MobileItem key={i} project={projectName(d)} item={d} showProgress />)}
            </Stack>
          )}
          {m.plan.length > 0 && (
            <Stack gap={4}>
              <Text size="xs" c="dimmed">다음 주 진행 예정 사항</Text>
              {m.plan.map((p, i) => <MobileItem key={i} project={projectName(p)} item={p} showProgress={false} />)}
            </Stack>
          )}
        </Stack>
      )}
    </Box>
  );
}

// 주간 업무보고 모아보기: 팀원별로 이번 주 한 일(프로젝트 열), 지난주 계획 달성, 다음 주 계획, 이슈·요청
export function WeeklyReportPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const week = weekFromParam(params.get("week"));
  const [selected, setSelected] = useState<number | null>(null);
  const [hidden, setHidden] = useState<number[]>(loadHidden);
  // 좁은 화면은 표 대신 팀원별 목록, 프로젝트 고르기는 제출 줄 오른쪽 버튼으로 접어 둠
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  const toggleColumn = (id: number) => {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    if (selected === id) setSelected(null);
  };
  // 묶음(전체·내부·외부) 체크: 묶음이 전부 보이면 모두 숨기고, 아니면 모두 보이게
  const toggleGroup = (ids: number[]) => {
    const allShown = ids.every((id) => !hidden.includes(id));
    const next = allShown ? [...new Set([...hidden, ...ids])] : hidden.filter((h) => !ids.includes(h));
    setHidden(next);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    if (allShown && selected !== null && ids.includes(selected)) setSelected(null);
  };
  // 팀 전용: 고른 팀이 바뀌면 다시 받음 (팀은 요청 머리글로 감)
  const activeTeam = useActiveTeam();
  const team = useQuery({ queryKey: ["weeklyReport", "team", week, activeTeam], queryFn: () => getTeamWeeklyReport(week) });
  const spacesQuery = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  const { data: spaces = [] } = spacesQuery;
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
  // 팀원 순서: 부서원 목록·연차 표와 함께 쓰는 순서, 보이는 팀의 팀원은 누구나 끌어서 바꿈 (서버도 자기 팀만 허용)
  const { user } = useCurrentUser();
  const reorder = useMemberReorder(members.map((m) => m.memberId), !!user);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useReorderAnimation(bodyRef);
  const allColumns = projectColumns(spaces);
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
  const border = "1px solid var(--sheet-line)";
  // 프로젝트 고르기 (넓은 화면은 카드 안, 좁은 화면은 펼침 안): 사이드바처럼 전체 → 내부·외부 프로젝트 묶음 → 기타
  // 묶음 이름이 곧 묶음 체크 상자 (일부만 보이면 반쯤 체크), 그 묶음의 프로젝트는 오른쪽(좁은 화면은 아래)
  const check = (c: (typeof allColumns)[number]) => (
    <Checkbox key={c.id} size="xs" label={c.name} styles={checkboxStyles} checked={!hidden.includes(c.id)} onChange={() => toggleColumn(c.id)} />
  );
  const groupCheck = (label: string, ids: number[]) => {
    const shown = ids.filter((id) => !hidden.includes(id)).length;
    return (
      <Checkbox size="xs" label={label} styles={groupCheckboxStyles} checked={shown === ids.length}
        indeterminate={shown > 0 && shown < ids.length} onChange={() => toggleGroup(ids)} />
    );
  };
  const sectionRows = SPACE_SECTIONS.map(({ value, label }) => ({ label, items: allColumns.filter((c) => c.section === value) }))
    .filter((row) => row.items.length > 0);
  const etcColumn = allColumns.find((c) => c.section === null);
  const filterHint = (text: string) => !mobile && <Text size="xs" c="dimmed" lh="20px">{text}</Text>;
  const projectFilter = (
    <Box style={{ display: "grid", gridTemplateColumns: mobile ? "1fr" : "auto 1fr", columnGap: 32, rowGap: mobile ? 8 : 12, alignItems: "start" }}>
      {groupCheck("전체", allColumns.map((c) => c.id))}
      {filterHint(`${allColumns.length}개 중 ${columns.length}개 표시`)}
      {sectionRows.map((row) => (
        <Fragment key={row.label}>
          <Box mt={mobile ? 4 : 0}>{groupCheck(row.label, row.items.map((c) => c.id))}</Box>
          <Group gap={8} wrap="wrap" style={{ columnGap: 20 }} pl={mobile ? 24 : 0} role="group" aria-label={row.label}>
            {row.items.map(check)}
          </Group>
        </Fragment>
      ))}
      {etcColumn && (
        <>
          <Box mt={mobile ? 4 : 0}><Checkbox size="xs" label={etcColumn.name} styles={groupCheckboxStyles} checked={!hidden.includes(etcColumn.id)} onChange={() => toggleColumn(etcColumn.id)} /></Box>
          {/* 넓은 화면 2열 칸 자리만 채움 (설명 문구 없음) */}
          {!mobile && <Box />}
        </>
      )}
    </Box>
  );
  // 근무 상황표 월 이동과 같은 모양: 테두리 없는 화살표와 큰 주 이름, 좁은 화면에서는 주 이름만 줄바꿈
  const weekNav = (
      <Group gap={4} wrap="nowrap" justify={mobile ? "center" : undefined}>
        <ActionIcon variant="subtle" color="gray" size="lg" aria-label="지난주" onClick={() => goWeek(addWeeks(week, -1))}>
          <ChevronLineIcon direction="left" size={18} />
        </ActionIcon>
        {/* 주 이름을 누르면 달력에서 특정 주를 고르거나 이번 주로 이동 */}
        <WeekPicker week={week} onSelect={goWeek}>
          <Group gap={8} wrap="wrap" align="baseline" justify={mobile ? "center" : undefined} style={{ rowGap: 0, minWidth: 0 }}>
            {/* 두 달에 걸친 주는 " · " 앞뒤에서만 줄바꿈 (한 주차 이름 안에서는 끊지 않음), 좁은 화면은 뒤쪽 연도를 빼 한 줄에 맞춤 (기간 12.28 – 1.1로 해가 바뀜을 알 수 있음) */}
            <Title order={3} fz={mobile ? 16 : undefined} ta={mobile ? "center" : undefined} style={{ fontVariantNumeric: "tabular-nums" }}>
              {(mobile ? weekTitle(week, true).replace(/ · \d{4}년 /, " · ") : weekTitle(week, true)).split(" · ").map((part, i) => (
                <span key={i}>{i > 0 && " · "}<span style={{ whiteSpace: "nowrap" }}>{part}</span></span>
              ))}
            </Title>
            <Text size={mobile ? "xs" : "sm"} c="dimmed">{weekRange(week, false)}</Text>
          </Group>
        </WeekPicker>
        <ActionIcon variant="subtle" color="gray" size="lg" aria-label="다음 주" onClick={() => goWeek(addWeeks(week, 1))}>
          <ChevronLineIcon direction="right" size={18} />
        </ActionIcon>
      </Group>
  );

  return (
    // 화면 진입 필수 데이터: 고른 주의 팀 보고, 프로젝트 열(spaces), 근무 상황 (받기 전 공통 로딩 표시, layout/PageGate)
    // 진입 뒤 다른 주로 옮겨 캐시가 없는 주를 받는 동안은 표 안 자리 표시
    <PageGate queries={[team, spacesQuery, ...statusQueries]} errorMessage="주간 업무를 불러오지 못했습니다.">
    <Stack gap={mobile ? 12 : "md"}>
      {mobile ? (
        <Stack gap={8}>
          <Group justify="space-between" wrap="nowrap" gap="sm" className="page-header">
            <PageTitle>주간 업무</PageTitle>
            <Button component={Link} to={`/weekly-report/write?week=${week}`} size="sm">주간 업무 작성하기</Button>
          </Group>
          {weekNav}
        </Stack>
      ) : (
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Group gap="sm" wrap="wrap" className="page-header">
            <PageTitle>주간 업무</PageTitle>
            {weekNav}
          </Group>
          <Button component={Link} to={`/weekly-report/write?week=${week}`}>주간 업무 작성하기</Button>
        </Group>
      )}

      {team.isError && <Alert color="red">주간 업무를 불러오지 못했습니다.</Alert>}
      {reorder.error && <Alert color="red">팀원 순서를 저장하지 못했습니다.</Alert>}

      {mobile ? (
        // 좁은 화면: 제출 줄 오른쪽에 프로젝트 고르기 버튼, 누르면 그 아래로 체크 목록을 펼침
        <MobileFilterPanel shown={columns.length} total={allColumns.length} border={border} filter={projectFilter}>
            <Group gap={10} wrap="nowrap">
              <Text size="sm" c="dimmed">제출</Text>
              <Progress w={mobile ? 56 : 96} size={6} color="green" value={members.length ? (submitted / members.length) * 100 : 0}
                aria-label={`${members.length}명 중 ${submitted}명 제출`} />
              {/* 받기 전에는 0 / 0 대신 자리 표시 */}
              {team.isPending ? <Skeleton h={12} w={32} radius="sm" animate={false} />
                : <Text size="sm" fw={700} style={{ fontVariantNumeric: "tabular-nums" }}>{submitted} / {members.length}</Text>}
            </Group>
        </MobileFilterPanel>
      ) : (
        <>
          <Paper withBorder radius="var(--radius-lg)" px={18} py={12}>
            <Group gap={10} wrap="nowrap">
              <Text size="sm" c="dimmed">제출</Text>
              <Progress w={mobile ? 56 : 96} size={6} color="green" value={members.length ? (submitted / members.length) * 100 : 0}
                aria-label={`${members.length}명 중 ${submitted}명 제출`} />
              {/* 받기 전에는 0 / 0 대신 자리 표시 */}
              {team.isPending ? <Skeleton h={12} w={32} radius="sm" animate={false} />
                : <Text size="sm" fw={700} style={{ fontVariantNumeric: "tabular-nums" }}>{submitted} / {members.length}</Text>}
            </Group>
          </Paper>
          {allColumns.length > 0 && (
            <Paper withBorder radius="var(--radius-lg)" px={18} py={12}>
              {projectFilter}
            </Paper>
          )}
        </>
      )}

      {mobile ? (
        // 좁은 화면: 표 대신 팀원마다 한 덩어리 (메인 "이번 주 주간 업무"처럼 프로젝트 태그 + 내용), 고르지 않은 프로젝트의 이번 주 항목은 뺌
        <Paper withBorder radius="var(--radius-lg)" component="ul" m={0} p={0} style={{ listStyle: "none", overflow: "hidden" }} aria-label="팀원별 주간 업무">
          {team.isPending && Array.from({ length: SKELETON_MEMBERS }, (_, index) => (
            <li key={`skeleton-${index}`} aria-hidden style={{ padding: "12px 16px" }}>
              <Skeleton h={12} w={72} radius="sm" animate={false} mb={8} />
              <Skeleton h={10} w="70%" radius="sm" animate={false} />
            </li>
          ))}
          {members.map((m) => (
            <MobileMember key={m.memberId} member={m} work={workLine(statuses.filter((st) => st.memberId === m.memberId))}
              done={m.done.filter((d) => !hidden.includes(columnOf(d.spaceId, projectIds)))}
              projectName={(item) => spaceName(columnOf(item.spaceId, projectIds) === NO_PROJECT ? null : item.spaceId)} />
          ))}
        </Paper>
      ) : (
        <Paper ref={wrapRef} withBorder radius="var(--radius-lg)" className="wr-team-wrap" style={{ overflow: "hidden", position: "relative" }}>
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
              <Table.Tbody ref={bodyRef}>
                {members.map((m) => {
                  const work = workLine(statuses.filter((s) => s.memberId === m.memberId));
                  const rate = m.previousPlanCount ? m.previousPlanDone / m.previousPlanCount : 1;
                  return (
                    <Table.Tr key={m.memberId} style={{ verticalAlign: "top" }} data-flip-id={`member-${m.memberId}`}
                      data-member-drop={reorder.target?.id === m.memberId ? (reorder.target.after ? "after" : "before") : undefined}
                      onDragOver={(event) => reorder.over(event, m.memberId)} onDrop={(event) => reorder.drop(event, m.memberId)}>
                      <Table.Td className="wr-pin-left">
                        {user && <button type="button" className="member-drag-handle" draggable
                          aria-label={`${m.name} 순서 변경`} onDragStart={(event) => reorder.start(event, m.memberId)} onDragEnd={reorder.end}>⠿</button>}
                        {/* 이름·직급은 줄바꿈하지 않음 */}
                        <Group gap={6} wrap="nowrap" style={{ whiteSpace: "nowrap" }}>
                          <Text size="sm" fw={600}>{m.name}</Text>
                          {m.jobRank && <RankBadge rank={m.jobRank} />}
                        </Group>
                        {work && <Text size="xs" c="dimmed">비고: {work}</Text>}
                      </Table.Td>
                      {columns.length === 0 ? <Table.Td /> : columns.map((c) => (
                        <Table.Td key={c.id} bg={selected === c.id ? "var(--mantine-color-default-hover)" : undefined}>
                          <Stack gap={8}>
                            {m.done.filter((d) => columnOf(d.spaceId, projectIds) === c.id).map((d, i) => <ItemText key={i} item={d} />)}
                          </Stack>
                        </Table.Td>
                      ))}
                      <Table.Td ta="center" className="wr-pin-carry" style={{ verticalAlign: "middle", fontVariantNumeric: "tabular-nums" }}
                        c={m.previousPlanCount === 0 ? "dimmed" : rate < 0.5 ? "red.8" : undefined}>
                        {m.previousPlanCount === 0 ? "–" : `${m.previousPlanDone} / ${m.previousPlanCount}`}
                      </Table.Td>
                      <Table.Td className="wr-pin-plan">
                        <Stack gap={8}>
                          {m.plan.map((p, i) => (
                            <Text key={i} component="div" size="sm" lh={1.5}>
                              <Badge size="sm" radius="sm" mr={6} fw={500} style={{ textTransform: "none", verticalAlign: 1 }}
                                variant={selected !== null && columnOf(p.spaceId, projectIds) === selected ? "filled" : "default"}
                                // 고른 프로젝트가 아니면 다른 라벨과 같은 회색 톤 배지
                                className={selected !== null && columnOf(p.spaceId, projectIds) === selected ? undefined : "tone-badge"} data-tone="gray"
                                color={selected !== null && columnOf(p.spaceId, projectIds) === selected ? "dark" : undefined}>
                                {spaceName(p.spaceId)}
                              </Badge>
                              <ItemContent item={p} />
                            </Text>
                          ))}
                        </Stack>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
                {/* 받기 전(캐시 없음) 팀원 줄 자리 표시: 정적인 막대 (받은 뒤 늘어나는 높이는 공통 레이아웃 전환이 이어 줌) */}
                {team.isPending && Array.from({ length: SKELETON_MEMBERS }, (_, index) => (
                  <Table.Tr key={`skeleton-${index}`} aria-hidden>
                    <Table.Td className="wr-pin-left"><Skeleton h={12} w={72} radius="sm" animate={false} /></Table.Td>
                    <Table.Td colSpan={Math.max(columns.length, 1)}><Skeleton h={10} w="60%" radius="sm" animate={false} /></Table.Td>
                    <Table.Td className="wr-pin-carry"><Skeleton h={10} w={36} radius="sm" animate={false} mx="auto" /></Table.Td>
                    <Table.Td className="wr-pin-plan"><Skeleton h={10} w="70%" radius="sm" animate={false} /></Table.Td>
                  </Table.Tr>
                ))}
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
      )}

      <Paper withBorder radius="var(--radius-lg)" px={mobile ? 16 : 18} py={mobile ? 12 : 16} component="section" aria-label="이슈 · 요청">
        <Title order={2} fz={15} fw={600} mb={6}>
          이슈 · 요청 {!team.isPending && <Text span size="sm" c="dimmed" fw={400} ml={4}>{issues.length}건</Text>}
        </Title>
        {/* 받기 전에는 "없습니다" 안내 대신 자리 표시 */}
        {team.isPending ? <Skeleton h={10} w="40%" radius="sm" animate={false} my={5} />
          : issues.length === 0 ? <Text size="sm" c="dimmed">이슈·요청이 없습니다.</Text> : (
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
    </PageGate>
  );
}

// 좁은 화면 제출 줄 + 프로젝트 고르기 접기 영역
// 열림 상태를 이 안에만 두어 펼치고 접을 때 화면 전체(표)를 다시 그리지 않음 (예전에는 누를 때마다 표까지 다시 그려 움직임이 늦게 시작됨)
function MobileFilterPanel({ shown, total, border, filter, children }: {
  shown: number;
  total: number;
  border: string;
  filter: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Paper withBorder radius="var(--radius-lg)" px={16} py={12}>
      <Group justify="space-between" wrap="nowrap" gap={12}>
        {children}
        {total > 0 && (
          <UnstyledButton className="wr-filter-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}
            aria-label={`프로젝트 고르기 (${shown} / ${total} 표시)`}>
            <Text span size="sm" c="dimmed">프로젝트</Text>
            <Text span size="sm" style={{ fontVariantNumeric: "tabular-nums" }}>{shown} / {total}</Text>
            <span aria-hidden style={{ display: "inline-flex", transition: "transform 120ms", transform: open ? "rotate(-90deg)" : "rotate(90deg)" }}>
              <ChevronLineIcon direction="right" size={14} />
            </span>
          </UnstyledButton>
        )}
      </Group>
      {/* 바깥 여백(margin) 대신 안쪽 여백만 써서 펼칠 때 잰 높이와 펼친 뒤 높이가 같게 함 (margin은 펼친 뒤 영역 밖으로 빠져 끝에서 8px 튀었음) */}
      <Collapse expanded={open} transitionDuration={180} keepMountedMode="display-none">
        <Box pt={12}>
          <Box pt={12} style={{ borderTop: border }}>{filter}</Box>
        </Box>
      </Collapse>
    </Paper>
  );
}
