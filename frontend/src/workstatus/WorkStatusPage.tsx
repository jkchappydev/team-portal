import { useEffect, useMemo, useState } from "react";
import { ActionIcon, Alert, Anchor, Box, Group, Skeleton, Text, Title } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearchParams } from "react-router-dom";
import { LIVE_TOPICS, useLiveRefresh } from "../api/live";
import { holidayMonthQuery, workStatusMonthQuery } from "./monthQueries";
import type { WorkStatusDto } from "../api/workStatuses";
import { useCurrentUser } from "../user/currentUser";
import { buildMonthGrid, expandToWeekdays, parseMonthParam, shiftMonth } from "./calendar";
import type { CalendarDay } from "./calendar";
import { DayLabel } from "./DayLabel";
import { calculateWeekMinHeight } from "./calendarLayout";
import { groupHolidaysByDate } from "./holidayCalendar";
import { TYPE_COLORS, TYPE_LABELS, TYPE_ORDER, chipBarColor } from "./types";
import { StatusLabel } from "./StatusLabel";
import { AnnualLeaveTable } from "./AnnualLeaveTable";
import { PageGate } from "../layout/PageGate";
import { ChevronLineIcon } from "../documents/DefaultIcons";
import { WorkStatusForm } from "./WorkStatusForm";
import { CURRENT_HIGHLIGHT_BACKGROUND, CURRENT_HIGHLIGHT_RING } from "./highlight";
import { MonthPicker } from "./MonthPicker";

const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
// 월~금 넓게, 일·토 좁게
const GRID_COLUMNS = "0.5fr repeat(5, 1fr) 0.5fr";
// 칸 경계선은 다른 화면과 같은 옅은 기본 테두리 (진한 선이면 칸이 칩보다 먼저 보임)
const CALENDAR_OUTER_BORDER = "var(--sheet-line)";
const CALENDAR_CELL_BORDER = "var(--sheet-line)";
// 쉬는 날(토·일·공휴일) 칸: 다크 모드에서 평일보다 밝아 보이지 않도록 옅게 구분 (글래스 달력은 index.css의 --ws-rest-bg로 한 단계 어둡게)
const WEEKEND_BACKGROUND = "var(--ws-rest-bg, var(--sheet-weekend-bg, light-dark(var(--mantine-color-gray-0), rgba(255, 255, 255, 0.03))))";
// 이번 달 밖 칸: 기본은 쉬는 날 칸과 같은 바탕에 날짜 숫자만 흐리게, 글래스 달력은 --ws-outside-bg로 쉬는 날보다 한 단계 더 어둡게
const OUTSIDE_MONTH_BACKGROUND = "var(--ws-outside-bg, var(--sheet-weekend-bg, light-dark(var(--mantine-color-gray-0), rgba(255, 255, 255, 0.03))))";
// 다크 글래스에서는 index.css가 --ws-head-bg로 반투명 머리를 넣음
const HEADER_BACKGROUND = "var(--ws-head-bg, light-dark(var(--mantine-color-gray-1), var(--mantine-color-dark-6)))";
// 달력 테두리 상자: 공통 칸(.glass-panel)이라 다크 글래스에서는 다른 칸과 같은 유리 재질·등장 (라이트 모습은 .ws-calendar-frame)
const CALENDAR_FRAME_CLASS = "glass-panel glass-frame ws-calendar-frame";
const DAY_NUMBER_COLOR = "light-dark(var(--mantine-color-gray-7), var(--mantine-color-dark-1))";

// 받기 전(캐시 없음) 근무 상황 자리 표시: 날짜 틀은 그대로 두고 평일 칸에 정적인 막대만 (칸마다 움직이지 않음, 공통 Skeleton 규칙)
// 받은 뒤 실제 칩 수만큼 칸이 늘어나는 것은 공통 레이아웃 전환이 교차 전환·높이 펼침으로 이어 줌 (motion/panelMotion.ts)
const SKELETON_PATTERN = [1, 0, 2, 1, 0, 1, 0];

function StatusSkeleton({ date }: { date: string }) {
  const count = SKELETON_PATTERN[Number(date.slice(8)) % SKELETON_PATTERN.length];
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} h={11} w={index === 0 ? "72%" : "54%"} radius="sm" animate={false} mb={5} aria-hidden />
      ))}
    </>
  );
}

// 근무 상황 칩 (달력 칸·좁은 화면 날짜 목록 공용), 고칠 수 있는 칩만 눌러 수정
function StatusChip({ item, editable, onEdit, mb = 1 }: { item: WorkStatusDto; editable: boolean; onEdit: () => void; mb?: number }) {
  return (
    <Box
      mb={mb}
      fz="xs"
      title={item.label}
      // 바탕 없는 한 줄, 고칠 수 있는 칩만 마우스를 올리면 옅은 바탕 (index.css .ws-chip)
      className="ws-chip"
      data-editable={editable || undefined}
      style={{ cursor: editable ? "pointer" : "default" }}
      onClick={(e) => {
        // 다른 팀원 칩은 눌러도 수정 창을 열지 않음 (빈 칸 클릭 등록으로도 넘기지 않음)
        e.stopPropagation();
        if (editable) onEdit();
      }}
    >
      <StatusLabel item={item} />
    </Box>
  );
}

// 좁은 화면용 날짜별 목록: 그 달의 모든 날 (주말은 옅은 배경)
// 날짜 줄을 누르면 그 날로 등록, 칩을 누르면 수정 (달력과 같은 조작)
function DayList({ days, byDate, holidaysByDate, today, loading, canEdit, onCreate, onEdit }: {
  days: CalendarDay[];
  loading: boolean;
  byDate: Map<string, WorkStatusDto[]>;
  holidaysByDate: Map<string, { date: string; name: string }[]>;
  today: string;
  canEdit: (item: WorkStatusDto) => boolean;
  onCreate: (date: string) => void;
  onEdit: (item: WorkStatusDto, date: string) => void;
}) {
  const shown = days.filter((day) => day.inMonth);
  return (
    <Box className={CALENDAR_FRAME_CLASS} aria-label="날짜별 근무 상황" aria-busy={loading || undefined}>
      {shown.map((day, index) => {
        const holidays = holidaysByDate.get(day.date) ?? [];
        const isToday = day.date === today;
        return (
          <Box key={day.date} className="ws-day" data-in-month data-today={isToday || undefined} data-testid={`ws-day-${day.date}`}
            onClick={() => onCreate(day.date)}
            style={{
              // 날짜와 칩·기념일을 세로 가운데로 맞춤 (위로 붙어 보이지 않게, 여러 개면 묶음 가운데에 날짜)
              display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", minHeight: 44, cursor: "pointer",
              borderTop: index > 0 ? `1px solid ${CALENDAR_CELL_BORDER}` : undefined,
              background: isToday ? CURRENT_HIGHLIGHT_BACKGROUND : day.weekend || holidays.length > 0 ? WEEKEND_BACKGROUND : undefined,
              boxShadow: isToday ? CURRENT_HIGHLIGHT_RING : undefined,
            }}>
            <DayLabel date={day.date} holiday={holidays.length > 0} today={isToday} />
            {/* 항목 사이만 4px 간격 (아래 여백이 남으면 묶음이 위로 쏠려 보임) */}
            <Box style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
              {holidays.map((holiday) => (
                <Text key={holiday.name} c="red" fz="xs" fw={600} lh={1.2}>{holiday.name}</Text>
              ))}
              {byDate.get(day.date)?.map((item) => (
                <StatusChip key={item.id} item={item} editable={canEdit(item)} onEdit={() => onEdit(item, day.date)} mb={0} />
              ))}
              {loading && !day.weekend && <StatusSkeleton date={day.date} />}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

function todayString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function WorkStatusPage() {
  const { user } = useCurrentUser();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  // 알림에서 ?month=YYYY-MM으로 들어오면 그 달을 보여 줌 (같은 주소로 다시 들어와도 이동마다 한 번 적용)
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const target = parseMonthParam(searchParams.get("month"));
  if (target && appliedKey !== location.key) {
    setAppliedKey(location.key);
    setYear(target.year);
    setMonth(target.month);
  }
  // 적용한 달은 주소에서 지움 (새로고침하면 알림의 달이 아니라 이번 달로 열리게)
  const hasMonthParam = searchParams.has("month");
  useEffect(() => {
    if (!hasMonthParam) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("month");
      return next;
    }, { replace: true });
  }, [hasMonthParam, setSearchParams]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WorkStatusDto | null>(null);
  const [defaultDate, setDefaultDate] = useState(todayString);
  const today = todayString();
  // 좁은 화면(sm 미만)은 7칸 달력 대신 날짜별 목록
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  // 관리자·개발자는 모든 팀원, 일반 팀원은 본인 근무 상황만 등록·수정
  const canManageOthers = !!(user?.admin || user?.developer);
  const canEdit = (item: WorkStatusDto) => canManageOthers || item.memberId === user?.id;

  // 다른 팀원이 등록·수정·삭제한 근무 상황과 연차를 새로고침 없이 바로 반영
  useLiveRefresh(LIVE_TOPICS.workStatus, [["workStatuses"], ["annualLeaves"]]);

  // 화면 진입 필수 데이터: 이번 달 근무 상황·공휴일 (받기 전에는 공통 로딩 표시, layout/PageGate)
  // 진입 뒤 다른 달로 옮겨 캐시가 없는 달을 받는 동안(loading)은 달력 칸에 자리 표시
  const statusQuery = useQuery(workStatusMonthQuery(year, month));
  const holidayQuery = useQuery(holidayMonthQuery(year, month));

  // 이번 달을 받은 뒤 이전·다음 달을 미리 받아 둠 (달을 옮기면 기다림 없이 바로 표시)
  const queryClient = useQueryClient();
  const loaded = statusQuery.isSuccess;
  useEffect(() => {
    if (!loaded) return;
    for (const delta of [-1, 1]) {
      const near = shiftMonth(year, month, delta);
      void queryClient.prefetchQuery(workStatusMonthQuery(near.year, near.month));
      void queryClient.prefetchQuery(holidayMonthQuery(near.year, near.month));
    }
  }, [loaded, year, month, queryClient]);
  const { data: items = [], error, isPending: loading } = statusQuery;
  const { data: holidays = [], error: holidayError } = holidayQuery;
  const grid = useMemo(() => buildMonthGrid(year, month), [year, month]);
  const byDate = useMemo(() => expandToWeekdays(items, year, month), [items, year, month]);
  const holidaysByDate = useMemo(() => groupHolidaysByDate(holidays), [holidays]);

  const moveMonth = (delta: number) => {
    const next = shiftMonth(year, month, delta);
    setYear(next.year);
    setMonth(next.month);
  };

  // 날짜 칸 클릭 또는 등록 버튼으로 신규 등록 폼 열기
  const openCreate = (date: string) => {
    setEditing(null);
    setDefaultDate(date);
    setFormOpen(true);
  };

  // 누른 날짜도 함께 넘김 (여러 날짜 항목 중 그날만 반차 등으로 바꿀 때 사용)
  const openEdit = (item: WorkStatusDto, date: string) => {
    setEditing(item);
    setDefaultDate(date);
    setFormOpen(true);
  };

  return (
    <PageGate queries={[statusQuery, holidayQuery]} errorMessage="근무 상황을 불러오지 못했습니다.">
      {/* 등록은 날짜 칸 클릭으로 하므로 상단에는 월 이동만 둠 */}
      {/* 가운데 월 이동, 오른쪽 위에 종류별 색 범례 */}
      {/* 좁은 화면은 월 이동 아래 줄에 범례 */}
      <Box mb="sm" style={mobile
        ? { display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }
        : { display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center" }}>
        {!mobile && <span />}
        <Group gap="md" wrap="nowrap">
          <ActionIcon variant="subtle" color="gray" size="lg" aria-label="이전 달" onClick={() => moveMonth(-1)}><ChevronLineIcon direction="left" size={18} /></ActionIcon>
          {/* 제목을 누르면 원하는 연월로 바로 이동 */}
          <MonthPicker
            year={year}
            month={month}
            onSelect={(nextYear, nextMonth) => {
              setYear(nextYear);
              setMonth(nextMonth);
            }}
          >
            {/* 한 자리·두 자리 달에 따라 좌우 화살표가 움직이지 않도록 제목 폭 고정 */}
            <Title order={3} fz={mobile ? 18 : undefined} ta="center" style={{ width: "6.5em", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
              {year}년 {month}월
            </Title>
          </MonthPicker>
          <ActionIcon variant="subtle" color="gray" size="lg" aria-label="다음 달" onClick={() => moveMonth(1)}><ChevronLineIcon direction="right" size={18} /></ActionIcon>
        </Group>
        <Group gap={10} justify={mobile ? "center" : "flex-end"} aria-label="근무 상황 종류 범례">
          {TYPE_ORDER.map((type) => (
            <Group key={type} gap={4} wrap="nowrap">
              {/* 근무 상황 줄 앞 막대와 같은 모양·색 */}
              <Box w={3} h={11} style={{ borderRadius: 2, background: chipBarColor(TYPE_COLORS[type]) }} />
              <Text fz="xs" c="dimmed">{TYPE_LABELS[type]}</Text>
            </Group>
          ))}
        </Group>
      </Box>
      {error && <Alert color="red" mb="sm">근무 상황을 불러오지 못했습니다.</Alert>}
      {holidayError && <Alert color="yellow" mb="sm">공휴일 정보를 불러오지 못했습니다.</Alert>}
      {mobile ? (
        <DayList days={grid.flat()} byDate={byDate} holidaysByDate={holidaysByDate} today={today} loading={loading}
          canEdit={canEdit} onCreate={openCreate} onEdit={openEdit} />
      ) : (
      <Box className={CALENDAR_FRAME_CLASS} aria-busy={loading || undefined}>
        <Box style={{ display: "grid", gridTemplateColumns: GRID_COLUMNS, background: HEADER_BACKGROUND }}>
          {DAY_NAMES.map((name, i) => (
            <Box
              key={name}
              ta="center"
              py={6}
              fz="sm"
              c={i === 0 ? "red" : i === 6 ? "blue" : undefined}
              style={{ borderBottom: `1px solid ${CALENDAR_OUTER_BORDER}` }}
            >
              {name}
            </Box>
          ))}
        </Box>
        {grid.map((week) => (
          <Box
            key={week[0].date}
            style={{
              display: "grid",
              gridTemplateColumns: GRID_COLUMNS,
              gridAutoRows: "minmax(92px, max-content)",
              minHeight: calculateWeekMinHeight(
                week.map((day) => day.inMonth
                  ? (byDate.get(day.date)?.length ?? 0) + (holidaysByDate.get(day.date)?.length ?? 0)
                  : 0),
              ),
            }}
          >
            {week.map((day) => {
              const isToday = day.date === today && day.inMonth;
              return (
                <Box
                  key={day.date}
                  p={6}
                  mih={92}
                  // 이번 달 칸은 마우스를 올리면 강조 (index.css .ws-day)
                  className="ws-day"
                  data-in-month={day.inMonth || undefined}
                  data-today={isToday || undefined}
                  onClick={() => day.inMonth && openCreate(day.date)}
                  style={{
                    borderRight: `1px solid ${CALENDAR_CELL_BORDER}`,
                    borderBottom: `1px solid ${CALENDAR_CELL_BORDER}`,
                    background: !day.inMonth
                      ? OUTSIDE_MONTH_BACKGROUND
                      : isToday
                        ? CURRENT_HIGHLIGHT_BACKGROUND
                        : day.weekend || holidaysByDate.has(day.date)
                          ? WEEKEND_BACKGROUND
                          : undefined,
                    boxShadow: day.inMonth && isToday ? CURRENT_HIGHLIGHT_RING : undefined,
                    cursor: day.inMonth ? "pointer" : "default",
                    minWidth: 0,
                    height: "100%",
                    overflow: "visible",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <Box
                    fz="xs"
                    // 오늘 날짜는 칸 배경과 함께 숫자를 굵게 표시
                    fw={isToday ? 700 : 500}
                    mb={3}
                    style={{
                      flexShrink: 0,
                      color: holidaysByDate.has(day.date) ? "var(--mantine-color-red-text)" : DAY_NUMBER_COLOR,
                      opacity: day.inMonth ? 1 : 0.45,
                    }}
                  >
                    {Number(day.date.slice(8))}
                  </Box>
                  {day.inMonth && holidaysByDate.get(day.date)?.map((holiday) => (
                    <Text
                      key={`${holiday.date}-${holiday.name}`}
                      c="red"
                      fz="xs"
                      fw={600}
                      lh={1.2}
                      mb={1}
                      title={holiday.name}
                      style={{ flexShrink: 0, overflowWrap: "anywhere" }}
                    >
                      {holiday.name}
                    </Text>
                  ))}
                  {day.inMonth && byDate.get(day.date)?.map((item) => (
                    <StatusChip key={item.id} item={item} editable={canEdit(item)} onEdit={() => openEdit(item, day.date)} />
                  ))}
                  {loading && day.inMonth && !day.weekend && <StatusSkeleton date={day.date} />}
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>
      )}
      <Text fz="xs" c="dimmed" mt={6} ta="right">
        공휴일 정보 출처:{" "}
        <Anchor
          href="https://www.data.go.kr/data/15012690/openapi.do"
          target="_blank"
          rel="noopener noreferrer"
          inherit
        >
          공공데이터포털 한국천문연구원 특일 정보
        </Anchor>
      </Text>
      <AnnualLeaveTable year={year} />
      <WorkStatusForm
        opened={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editing}
        defaultDate={defaultDate}
        currentUserId={user?.id ?? null}
        canManageOthers={canManageOthers}
      />
    </PageGate>
  );
}
