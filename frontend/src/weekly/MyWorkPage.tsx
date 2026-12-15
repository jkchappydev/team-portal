import { useState } from "react";
import { Alert, Box, Button, Group, Paper, Select, Stack, Text, UnstyledButton } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listSpaces } from "../api/spaces";
import { getMyWeeklyReportHistory } from "../api/weeklyReports";
import type { MyWeeklyReportEntry, WeeklyReportItem } from "../api/weeklyReports";
import { currentWeek, weekTitle } from "./week";
import { ToneBadge } from "../members/RankBadge";
import { Section } from "./MyWeeklyReportPage";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { ItemContent } from "./ItemContent";
import { PageGate } from "../layout/PageGate";

const STATUS_LABELS: Record<MyWeeklyReportEntry["status"], string> = { NONE: "미작성", DRAFT: "임시 저장", SUBMITTED: "제출" };

// 읽기 전용 항목 줄: 작성 화면 줄과 같은 칸 배치(프로젝트 · 내용 · 진행률 88px, 줄 사이 점선)에서 입력 칸 테두리와 지우기·항목 추가만 뺀 모양
// 프로젝트 칸은 입력 칸이 없어 160px이면 내용과 멀어지므로 120px, 내용보다 옅은 글자
function ItemRows({ label, items, spaceName, withProgress }: {
  label: string; items: WeeklyReportItem[]; spaceName: (id: number | null) => string; withProgress: boolean;
}) {
  if (items.length === 0) return <Text size="sm" c="dimmed">작성한 내용이 없습니다.</Text>;
  return (
    <Stack component="ul" gap={8} m={0} p={0} style={{ listStyle: "none" }} aria-label={label}>
      {items.map((item, i) => (
        <Group component="li" key={i} gap={8} wrap="wrap" align="flex-start" className="my-work-item">
          <Text size="sm" c="dimmed" truncate style={{ flex: "0 0 120px" }} title={spaceName(item.spaceId)}>{spaceName(item.spaceId)}</Text>
          <Text size="sm" style={{ flex: "1 1 240px", minWidth: 0, overflowWrap: "anywhere" }}><ItemContent item={item} /></Text>
          {withProgress && (
            <Text size="sm" c="dimmed" ta="right" style={{ flex: "0 0 88px" }}>{item.progress !== null ? `${item.progress}%` : ""}</Text>
          )}
        </Group>
      ))}
    </Stack>
  );
}

// 상태 배지: 제출은 평소 상태라 배지 없이 두고, 손이 필요한 임시 저장·미작성만 표시
function StatusBadge({ status }: { status: MyWeeklyReportEntry["status"] }) {
  if (status === "SUBMITTED") return null;
  return <ToneBadge tone={status === "DRAFT" ? "yellow" : "gray"} style={{ flexShrink: 0 }}>{STATUS_LABELS[status]}</ToneBadge>;
}

// 날짜는 앱 공통 형식(노트북·근무 상황과 같은 12/8(화))으로
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}(${DAYS[d.getDay()]})`;
// 그 주 월~금: "12/7(월) ~ 12/11(금)"
function periodOf(week: string): string {
  const [y, m, d] = week.split("-").map(Number);
  return `${day(new Date(y, m - 1, d))} ~ ${day(new Date(y, m - 1, d + 4))}`;
}
// 목록 줄 제목: 월 묶음 아래라 그 달 이름을 빼고 "2주차" (두 달에 걸친 주는 "5주차 · 12월 1주차")
function rowTitle(week: string): string {
  return weekTitle(week, false).replace(/^\d+월 /, "");
}
// 월 묶음: 그 주 월요일이 속한 달 (목록은 이미 최근 주부터)
function byMonth(reports: MyWeeklyReportEntry[]): { month: number; reports: MyWeeklyReportEntry[] }[] {
  const groups: { month: number; reports: MyWeeklyReportEntry[] }[] = [];
  for (const r of reports) {
    const month = Number(r.weekStart.slice(5, 7));
    const last = groups[groups.length - 1];
    if (last?.month === month) last.reports.push(r);
    else groups.push({ month, reports: [r] });
  }
  return groups;
}
// "12/8(화) 09:37 제출" (제출 전이면 마지막 저장 시각)
function stampOf(r: MyWeeklyReportEntry): string {
  const at = new Date(r.submittedAt ?? r.updatedAt);
  return `${day(at)} ${pad(at.getHours())}:${pad(at.getMinutes())} ${r.submittedAt ? "제출" : "저장"}`;
}

// 나의 업무: 왼쪽은 고른 해의 주차 목록(월별 묶음, 최근 주부터), 오른쪽은 고른 주의 내용
// 목록 모양은 공유 보관함과 같음 (가라앉은 면 위 둥근 줄, 고른 줄만 떠 있는 면)
// 매주 쌓이므로 한 해씩만 보여 줌 (최대 53줄, 연도는 목록 위에서 고름)
export function MyWorkPage() {
  // 고른 해 (처음엔 서버가 보고가 있는 가장 최근 해를 줌)
  const [year, setYear] = useState<number | null>(null);
  const history = useQuery({
    queryKey: ["weeklyReport", "me", "history", year],
    queryFn: () => getMyWeeklyReportHistory(year),
    placeholderData: keepPreviousData,
  });
  const { data: spaces = [] } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  const spaceName = (id: number | null) => spaces.find((s) => s.id === id)?.name ?? "기타";
  const reports = history.data?.reports ?? [];
  const years = history.data?.years ?? [];
  // 고른 주 (처음·해를 바꾼 뒤엔 그 해의 가장 최근 주)
  const [picked, setPicked] = useState<string | null>(null);
  const selected = reports.find((r) => r.weekStart === picked) ?? reports[0] ?? null;
  const changeYear = (value: string | null) => {
    if (!value) return;
    setYear(Number(value));
    setPicked(null);
  };

  return (
    // 화면 진입 필수 데이터: 주차 목록 (받기 전 공통 로딩 표시, 연도를 바꿀 때는 앞 목록을 둔 채 받음, layout/PageGate)
    <PageGate queries={[history]} errorMessage="주간 업무 목록을 불러오지 못했습니다.">
    {/* 다른 메뉴 화면과 같은 최대 폭 */}
    <Stack gap="md" maw={PAGE_MAX_WIDTH}>
      <PageHeader>
        <PageTitle>나의 업무</PageTitle>
        {/* 화면의 주 동작이라 외부 연락처 "연락처 추가"와 같은 채운 버튼 */}
        <Button component={Link} to={`/weekly-report/write?week=${currentWeek()}`}>주간 업무 작성하기</Button>
      </PageHeader>

      {history.isError && <Alert color="red">주간 업무 목록을 불러오지 못했습니다.</Alert>}
      {history.isSuccess && reports.length === 0 && (
        <Paper withBorder radius="var(--radius-lg)" px={18} py={24}>
          <Text size="sm" c="dimmed" ta="center">작성한 주간 업무가 없습니다.</Text>
        </Paper>
      )}

      {selected && (
        <Box className="forms-layout">
          {/* 왼쪽: 주차 목록 */}
          <Paper withBorder radius="md" p={6} className="forms-list" component="nav" aria-label="주차 목록">
            {/* 연도: 보고가 있는 해가 하나여도 같은 선택 칸으로 */}
            {/* 왼쪽 끝은 줄 글자(테두리 1 + 안쪽 10)와 같은 11px, 위는 목록 아래 여백과 같은 6px */}
            <Group gap={8} wrap="nowrap" pl={11} pr={6}>
              <Text component="label" htmlFor="my-work-year" size="xs" c="dimmed" style={{ flexShrink: 0 }}>연도 선택</Text>
              <Select id="my-work-year" size="xs" w={104} allowDeselect={false} value={String(history.data!.year)}
                data={years.map((y) => ({ value: String(y), label: `${y}년` }))} onChange={changeYear} />
            </Group>
            {byMonth(reports).map((g) => (
              <Box key={g.month} component="section" aria-label={`${g.month}월`}>
                <Text size="xs" c="dimmed" px={11} pt={12} pb={4}>{g.month}월</Text>
                {g.reports.map((r) => {
                  const active = r.weekStart === selected.weekStart;
                  return (
                    <Box key={r.weekStart} className="form-row" data-selected={active || undefined}>
                      <UnstyledButton className="form-row-select" onClick={() => setPicked(r.weekStart)} aria-current={active || undefined}
                        title={weekTitle(r.weekStart, true)}>
                        {/* 한 줄: 주차 · 기간(옅게) · 상태 배지(오른쪽 끝) */}
                        {/* 고른 주만 굵게 (공유 보관함 목록과 같음) */}
                        <Text size="sm" fw={active ? 600 : 400} style={{ flexShrink: 0 }}>{rowTitle(r.weekStart)}</Text>
                        <Text size="xs" c="dimmed" truncate style={{ flex: 1, minWidth: 0 }}>{periodOf(r.weekStart)}</Text>
                        <StatusBadge status={r.status} />
                      </UnstyledButton>
                    </Box>
                  );
                })}
              </Box>
            ))}
          </Paper>

          {/* 오른쪽: 고른 주 내용 */}
          {/* 작성 화면과 같은 세 구역 카드를 읽기 전용으로 (항목 추가·지우기·입력 칸 테두리 없음) */}
          <Stack gap="md" component="article" aria-label={weekTitle(selected.weekStart, true)} style={{ minWidth: 0 }}>
            <Group justify="space-between" wrap="wrap" gap="xs" mih={36}>
              <Group gap={8} align="baseline" wrap="wrap">
                <Text fw={700}>{weekTitle(selected.weekStart, true)}</Text>
                <Text size="sm" c="dimmed">{periodOf(selected.weekStart)}</Text>
                <StatusBadge status={selected.status} />
              </Group>
              <Group gap={10}>
                <Text size="xs" c="dimmed">{stampOf(selected)}</Text>
                <Button component={Link} to={`/weekly-report/write?week=${selected.weekStart}`} variant="default" size="compact-sm">
                  수정
                </Button>
              </Group>
            </Group>
            <Section title="이번 주 진행 사항">
              <ItemRows label="이번 주 진행 사항" items={selected.done} spaceName={spaceName} withProgress />
            </Section>
            <Section title="다음 주 진행 예정 사항">
              <ItemRows label="다음 주 진행 예정 사항" items={selected.plan} spaceName={spaceName} withProgress={false} />
            </Section>
            <Section title="이슈 · 요청">
              {selected.issue
                ? <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{selected.issue}</Text>
                : <Text size="sm" c="dimmed">작성한 내용이 없습니다.</Text>}
            </Section>
          </Stack>
        </Box>
      )}
    </Stack>
    </PageGate>
  );
}
