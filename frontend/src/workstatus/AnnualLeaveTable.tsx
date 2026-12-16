import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Alert, Group, HoverCard, NumberInput, Skeleton, Stack, Text, Title, Tooltip, UnstyledButton } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { updateAnnualLeave } from "../api/annualLeaves";
import type { AnnualLeaveSummaryDto, LeaveUsageDayDto } from "../api/annualLeaves";
import { leaveWeekRangeLabel } from "./calendar";
import { annualLeaveQuery } from "./annualLeaveQuery";
import { CURRENT_HIGHLIGHT_BACKGROUND, CURRENT_HIGHLIGHT_LINE, CURRENT_MONTH_HIGHLIGHT_BACKGROUND, currentMonthOf, currentWeekOf } from "./highlight";
import { useCurrentUser } from "../user/currentUser";
import { useMemberReorder } from "../members/useMemberReorder";
import { useActiveTeam } from "../useActiveTeam";
import { useReorderAnimation } from "../layout/reorderAnimation";
import { ChevronLineIcon } from "../documents/DefaultIcons";
import { copyText } from "../documents/clipboard";
import { showToast } from "../toast/toastStore";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const WEEKS = [1, 2, 3, 4, 5];

const BORDER = "1px solid var(--sheet-line)";
const MONTH_BORDER = "1px solid var(--sheet-strong-line)";
// 월 구분을 위해 짝수 달 열에 옅은 배경
const EVEN_MONTH_BG = "var(--sheet-band-bg)";

// 가로 스크롤 없이 화면 폭에 맞추도록 고정 레이아웃 + 작은 글자
// 테두리는 네 변을 따로 지정
const cell: CSSProperties = {
  borderTop: BORDER,
  borderRight: BORDER,
  borderBottom: BORDER,
  borderLeft: BORDER,
  // 숫자 폭은 고정폭 숫자로 맞춤 (주 칸이 약 14px라 좌우 여백을 두면 0.5도 잘림)
  padding: "3px 0",
  fontSize: 11,
  fontVariantNumeric: "tabular-nums",
  textAlign: "center",
  whiteSpace: "nowrap",
  overflow: "hidden",
};

const headCell: CSSProperties = { ...cell, fontWeight: 600, background: "var(--sheet-head-bg)" };
const monthEndCell: CSSProperties = { ...cell, borderRight: MONTH_BORDER };
// 큰 구역 경계(표 바깥, 이름 열, 머리글 아래, 합계·이월·확정·잔여 열)는 월 구분선과 같은 선
// 겹친 테두리는 왼쪽·위 칸 값이 이기므로 경계의 왼쪽·위 칸에 지정
const nameCell: CSSProperties = { ...cell, borderLeft: MONTH_BORDER, borderRight: MONTH_BORDER };
const sumCell: CSSProperties = { ...cell, borderRight: MONTH_BORDER };

const compactInput = {
  input: { height: 22, minHeight: 22, padding: "0 2px", fontSize: 11, textAlign: "center" as const },
};

function formatDays(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

const MEMO_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

// 칸 메모 한 줄 (예: 9/28 (월) 연차)
function memoLine({ date, label }: LeaveUsageDayDto): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = MEMO_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d} (${weekday}) ${label}`;
}

// 메모 한 건이 차감하는 일수 (공가·기타 0, 반반차 0.25, 반차 0.5, 그 외 1). 표기 앞 오전/오후는 무시
function memoDays(label: string): number {
  const type = label.replace(/^(오전|오후) /, "");
  if (type.startsWith("공가") || type.startsWith("기타")) return 0;
  if (type.startsWith("반반차")) return 0.25;
  if (type.startsWith("반차")) return 0.5;
  return 1;
}

// 날짜마다 한 줄씩 "7/22 (1)" 형식으로 (같은 날 두 건이면 일수를 더해 한 줄)
function usageCopyText(dates: LeaveUsageDayDto[]): string {
  const byDate = new Map<string, number>();
  dates.forEach(({ date, label }) => byDate.set(date, (byDate.get(date) ?? 0) + memoDays(label)));
  return [...byDate].map(([date, days]) => {
    const [, m, d] = date.split("-").map(Number);
    return `${m}/${d} (${formatDays(days)})`;
  }).join("\n");
}

// 알림에 복사한 내용을 한 줄로 함께 보여줌 (예: "11/9 (1), 11/10 (0.5) 복사했습니다")
function copyUsage(dates: LeaveUsageDayDto[]) {
  const text = usageCopyText(dates);
  copyText(text)
    .then(() => showToast(`${text.replace(/\n/g, ", ")} 복사했습니다`))
    .catch(() => showToast("복사하지 못했습니다"));
}

// 사용 일수 칸. 마우스를 올리면 구글 시트 메모처럼 그 주에 연차를 쓴 날짜를 칸 오른쪽에 보여주고, 누르면 그 날짜들을 복사
function UsageCell({ testId, days, dates, style, frame }: {
  testId: string;
  frame?: string;
  days: number | undefined;
  dates: LeaveUsageDayDto[];
  style: CSSProperties;
}) {
  const copyable = days !== undefined && dates.length > 0;
  const td = (
    <td data-testid={testId} data-week-frame={frame} className={copyable ? "leave-usage-copy" : undefined}
      style={style} onClick={copyable ? () => copyUsage(dates) : undefined}>
      {days !== undefined ? formatDays(days) : ""}
    </td>
  );
  if (!copyable) return td;
  return (
    <HoverCard position="right-start" offset={2} openDelay={100} closeDelay={0} transitionProps={{ duration: 0 }} shadow="md" radius={0}>
      <HoverCard.Target>{td}</HoverCard.Target>
      {/* 메모는 보기 전용: 마우스가 통과해 메모에 가려진 옆 칸도 바로 누를 수 있게 */}
      <HoverCard.Dropdown p="6px 10px" style={{ minWidth: 140, pointerEvents: "none" }}>
        {dates.map((day) => (
          <Text key={`${day.date}-${day.label}`} fz="sm" lh={1.5} style={{ whiteSpace: "nowrap" }}>{memoLine(day)}</Text>
        ))}
      </HoverCard.Dropdown>
    </HoverCard>
  );
}

// 이번 달 열은 머리글부터 사용 칸까지 옅은 강조 배경, 그 외 짝수 달은 옅은 회색
function monthBg(month: number, currentMonth: number | null): string | undefined {
  if (month === currentMonth) return CURRENT_MONTH_HIGHLIGHT_BACKGROUND;
  return month % 2 === 0 ? EVEN_MONTH_BG : undefined;
}

// 마지막 팀원 줄은 표 바깥 아래 선
function lastRow(last: boolean): CSSProperties {
  return last ? { borderBottom: MONTH_BORDER } : {};
}

type CurrentWeek = ReturnType<typeof currentWeekOf>;
// 이번 주 열은 주 번호 머리글부터 마지막 팀원 줄까지 강조 1px 사각형으로 둘러쌈 (근무 상황표 오늘 칸과 같은 선)
// 칸 테두리·안쪽 그림자로 그리면 줄 사이 회색 선이 강조 선 위로 올라오므로 칸 위 별도 층(index.css [data-week-frame]::after)으로 그림
// 선 색은 light-dark()라 CSS 압축기를 거치지 않도록 인라인 변수로 넘기고, 위아래로 1px 넘쳐 그리도록 잘림 해제
function weekFrame(month: number, week: number, currentWeek: CurrentWeek, edge: { top?: boolean; bottom?: boolean }) {
  if (currentWeek?.month !== month || currentWeek.week !== week) return { attr: undefined, style: {} };
  const attr = [edge.top && "top", edge.bottom && "bottom"].filter(Boolean).join(" ") || "middle";
  // 이번 주 열 바탕은 근무 상황표 오늘 칸과 같은 강조 바탕 (이번 달 바탕 위에 덮어씀)
  const style = { position: "relative", overflow: "visible", background: CURRENT_HIGHLIGHT_BACKGROUND, "--week-frame-line": CURRENT_HIGHLIGHT_LINE } as CSSProperties;
  return { attr, style };
}

interface AnnualLeaveRowProps {
  item: AnnualLeaveSummaryDto;
  year: number;
  currentMonth: number | null;
  currentWeek: CurrentWeek;
  last: boolean;
  admin: boolean;
  reorder: ReturnType<typeof useMemberReorder>;
}

// 이월·확정 연차 입력 칸과 저장 (표 줄·모바일 카드 공용)
function useBalanceInputs(item: AnnualLeaveSummaryDto, year: number) {
  const queryClient = useQueryClient();
  const [confirmedDays, setConfirmedDays] = useState<number | string>(item.confirmedDays);
  const [carriedDays, setCarriedDays] = useState<number | string>(item.carriedDays);
  const update = useMutation({
    mutationFn: () => updateAnnualLeave(item.memberId, year, {
      confirmedDays: Number(confirmedDays),
      carriedDays: Number(carriedDays),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["annualLeaves", year] }),
  });
  const changed = Number(confirmedDays) !== item.confirmedDays || Number(carriedDays) !== item.carriedDays;
  const invalid = confirmedDays === "" || carriedDays === ""
    || Number(confirmedDays) < 0 || Number(carriedDays) < 0;

  // 저장 버튼 없이 입력을 마치면(포커스 이동·Enter) 바로 저장
  const saveIfChanged = () => {
    if (changed && !invalid && !update.isPending) {
      update.mutate();
    }
  };

  // 퇴사·비활성 팀원 줄은 값만 보여줌
  const balanceInput = (label: string, value: number | string, onChange: (v: number | string) => void) => !item.editable ? (
    <span aria-label={`${item.memberName} ${label}`}>{formatDays(Number(value))}</span>
  ) : (
    <NumberInput
      aria-label={`${item.memberName} ${label}`}
      value={value}
      onChange={onChange}
      onBlur={saveIfChanged}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      min={0}
      step={0.25}
      decimalScale={2}
      hideControls
      size="xs"
      variant="unstyled"
      className="balance-input"
      title={`${label} 입력 (Enter를 누르거나 다른 곳을 누르면 저장)`}
      error={update.isError || undefined}
      styles={compactInput}
    />
  );

  return {
    carried: balanceInput("이월 연차", carriedDays, setCarriedDays),
    confirmed: balanceInput("확정 연차", confirmedDays, setConfirmedDays),
  };
}

function AnnualLeaveRow({ item, year, currentMonth, currentWeek, last, admin, reorder }: AnnualLeaveRowProps) {
  const inputs = useBalanceInputs(item, year);
  // 월-주 → 사용 일수와 날짜
  const usage = new Map(item.weeklyUsages.map((u) => [`${u.month}-${u.week}`, u]));

  return (
    <tr data-flip-id={`member-${item.memberId}`} data-member-drop={reorder.target?.id === item.memberId ? (reorder.target.after ? "after" : "before") : undefined}
      onDragOver={(event) => reorder.over(event, item.memberId)} onDrop={(event) => reorder.drop(event, item.memberId)}>
      <td style={{ ...nameCell, ...lastRow(last), position: "relative", overflow: "visible", textAlign: "left", paddingLeft: 6, fontWeight: 600,
        color: item.editable ? undefined : "var(--mantine-color-dimmed)" }} title={item.memberName}>
        {admin && <button type="button" className="member-drag-handle" draggable
          aria-label={`${item.memberName} 순서 변경`} onDragStart={(event) => reorder.start(event, item.memberId)} onDragEnd={reorder.end}>⠿</button>}
        {item.memberName}
      </td>
      {MONTHS.flatMap((month) => WEEKS.map((week) => {
        const weekUsage = usage.get(`${month}-${week}`);
        const frame = weekFrame(month, week, currentWeek, { bottom: last });
        return (
          <UsageCell
            key={`${month}-${week}`}
            testId={`usage-${item.memberId}-${month}-${week}`}
            days={weekUsage?.days}
            dates={weekUsage?.dates ?? []}
            frame={frame.attr}
            style={{ ...(week === WEEKS.length ? monthEndCell : cell), ...lastRow(last), background: monthBg(month, currentMonth), ...frame.style }}
          />
        );
      }))}
      <td style={{ ...sumCell, ...lastRow(last), fontWeight: 600 }}>{formatDays(item.usedDays)}</td>
      <td style={{ ...sumCell, ...lastRow(last) }}>{inputs.carried}</td>
      <td style={{ ...sumCell, ...lastRow(last) }}>{inputs.confirmed}</td>
      <td style={{ ...sumCell, ...lastRow(last), fontWeight: 700, color: item.remainingDays < 0 ? "var(--mantine-color-red-filled)" : undefined }}>
        {formatDays(item.remainingDays)}
      </td>
    </tr>
  );
}

// 좁은 화면용 요약 표 칸 (PC 표보다 조금 큰 글자)
const summaryCell: CSSProperties = { ...cell, fontSize: 13, padding: "6px 2px" };
const summaryHead: CSSProperties = { ...summaryCell, fontWeight: 600, background: "var(--sheet-head-bg)" };

// 좁은 화면용 요약 표 한 줄: 이름 | 사용 | 이월 | 확정 | 잔여 (이월·확정은 PC 표처럼 칸에서 바로 수정)
// 이름을 누르면 그 아래 줄에 월별로 연차를 쓴 날짜(PC 표 칸 메모와 같은 내용)를 펼침
function AnnualLeaveSummaryRow({ item, year }: { item: AnnualLeaveSummaryDto; year: number }) {
  const [opened, setOpened] = useState(false);
  const inputs = useBalanceInputs(item, year);
  // 월별 사용 날짜 (주 단위 기록을 월로 모음)
  const byMonth = MONTHS.map((month) => ({
    month,
    dates: item.weeklyUsages.filter((u) => u.month === month).flatMap((u) => u.dates ?? []),
    days: item.weeklyUsages.filter((u) => u.month === month).reduce((sum, u) => sum + u.days, 0),
  })).filter((m) => m.dates.length > 0 || m.days > 0);
  return (
    <>
      <tr>
        <td style={{ ...summaryCell, textAlign: "left", paddingLeft: 8, fontWeight: 600 }}>
          <UnstyledButton onClick={() => setOpened((v) => !v)} aria-expanded={opened} aria-label={`${item.memberName} 연차 자세히`}
            fz={13} fw={600} c={item.editable ? undefined : "dimmed"} style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
            <span aria-hidden style={{ display: "inline-flex", transition: "transform 120ms", transform: opened ? "rotate(90deg)" : undefined }}><ChevronLineIcon direction="right" size={14} /></span>
            {item.memberName}
          </UnstyledButton>
        </td>
        <td style={summaryCell}>{formatDays(item.usedDays)}</td>
        <td style={summaryCell}>{inputs.carried}</td>
        <td style={summaryCell}>{inputs.confirmed}</td>
        <td style={{ ...summaryCell, fontWeight: 700, color: item.remainingDays < 0 ? "var(--mantine-color-red-filled)" : undefined }}>
          {formatDays(item.remainingDays)}
        </td>
      </tr>
      {opened && (
        <tr>
          <td colSpan={5} style={{ ...summaryCell, textAlign: "left", whiteSpace: "normal", padding: "6px 10px", background: "var(--sheet-band-bg)" }}>
            {byMonth.length === 0 ? (
              <Text fz="sm" c="dimmed">사용한 연차가 없습니다.</Text>
            ) : byMonth.map(({ month, dates, days }) => (
              <Group key={month} className="annual-leave-month-row" gap="sm" wrap="nowrap" align="flex-start" py={4}>
                <Text fz="sm" fw={600} w={36} style={{ flexShrink: 0 }}>{month}월</Text>
                <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
                  {dates.map((day) => <Text key={`${day.date}-${day.label}`} fz="sm">{memoLine(day)}</Text>)}
                </Stack>
                {/* 일수를 누르면 그 달 날짜를 PC 칸과 같은 형식으로 복사 */}
                <UnstyledButton fz="sm" c="dimmed" className="leave-usage-copy" style={{ flexShrink: 0 }}
                  onClick={() => copyUsage(dates)} aria-label={`${month}월 날짜 복사`}>{formatDays(days)}일</UnstyledButton>
              </Group>
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

// 받기 전(캐시 없음) 팀원 줄 자리 표시: 이름 칸과 나머지 칸을 하나로 묶은 정적인 막대 (칸마다 움직이지 않음, 공통 Skeleton 규칙)
// 받은 뒤 실제 팀원 수만큼 표가 늘어나는 것은 공통 레이아웃 전환이 교차 전환·높이 펼침으로 이어 줌
const SKELETON_ROWS = 5;

function SkeletonRows({ columns }: { columns: number }) {
  return (
    <>
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <tr key={index} aria-hidden>
          <td style={{ ...cell, height: 26 }}><Skeleton h={10} w="70%" radius="sm" animate={false} mx="auto" /></td>
          <td colSpan={columns - 1} style={{ ...cell, height: 26 }}><Skeleton h={8} w="94%" radius="sm" animate={false} mx="auto" /></td>
        </tr>
      ))}
    </>
  );
}

export function AnnualLeaveTable({ year }: { year: number }) {
  // 좁은 화면(sm 미만)은 주 단위 표 대신 이름·사용·이월·확정·잔여 요약 표
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  const currentMonth = currentMonthOf(year);
  const currentWeek = currentWeekOf(year);
  // 연차 표는 팀 전용이라 고른 팀이 바뀌면 다시 받음 (팀은 요청 머리글로 감)
  const activeTeam = useActiveTeam();
  const { data = [], error, isPending: loading } = useQuery(annualLeaveQuery(year, activeTeam));
  const { user } = useCurrentUser();
  const reorder = useMemberReorder(data.map((item) => item.memberId), !!user?.admin);
  // 순서를 바꾸면 팀원 줄들이 새 위치로 미끄러지게 (팀원 관리 화면과 같은 효과)
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useReorderAnimation(bodyRef);

  return (
    <section>
      <Title order={4} mt="xl" mb="xs">{year}년 연차 사용 현황</Title>
      {error && <Alert color="red" mb="sm">연차 정보를 불러오지 못했습니다.</Alert>}
      {reorder.error && <Alert color="red" mb="sm">팀원 순서를 저장하지 못했습니다.</Alert>}
      {/* 표를 감싸는 공통 칸(.glass-panel): 라이트에서는 모습 변화 없고, 다크 글래스에서는 다른 칸과 같은 유리 재질·등장 */}
      <div className="glass-panel glass-frame glass-frame-pad">
      {mobile ? (
        <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed" }} aria-label={`${year}년 연차 요약`}>
          <colgroup>
            <col />
            <col style={{ width: 52 }} />
            <col style={{ width: 52 }} />
            <col style={{ width: 52 }} />
            <col style={{ width: 52 }} />
          </colgroup>
          <thead>
            <tr>
              <th style={summaryHead}>이름</th>
              <th style={summaryHead}>사용</th>
              <th style={summaryHead}>이월</th>
              <th style={summaryHead}>확정</th>
              <th style={summaryHead}>잔여</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item) => (
              <AnnualLeaveSummaryRow key={`${year}-${item.memberId}-${item.confirmedDays}-${item.carriedDays}`} item={item} year={year} />
            ))}
            {loading && <SkeletonRows columns={5} />}
          </tbody>
        </table>
      ) : (
      // 표보다 좁은 창에서만 가로 스크롤 허용
      <div className="annual-leave-scroll">
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 900, tableLayout: "fixed" }}>
          <colgroup>
            <col style={{ width: 64 }} />
            {MONTHS.flatMap((month) => WEEKS.map((week) => <col key={`${month}-${week}`} />))}
            <col style={{ width: 40 }} />
            <col style={{ width: 40 }} />
            <col style={{ width: 40 }} />
            <col style={{ width: 40 }} />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} style={{ ...headCell, ...nameCell, fontWeight: 600, borderTop: MONTH_BORDER, borderBottom: MONTH_BORDER }}>이름</th>
              {MONTHS.map((month) => (
                <th
                  key={month}
                  colSpan={WEEKS.length}
                  data-current-month={month === currentMonth || undefined}
                  style={{ ...headCell, borderTop: MONTH_BORDER, borderRight: MONTH_BORDER, borderBottom: MONTH_BORDER, background: month === currentMonth ? CURRENT_MONTH_HIGHLIGHT_BACKGROUND : headCell.background }}
                >
                  {month}월
                </th>
              ))}
              {/* 두 줄을 차지하는 칸은 아래 줄(주 번호) 구간에서 자기 왼쪽 선이 이겨 12월 5주 오른쪽 선을 덮으므로 왼쪽도 같은 선 */}
              <th rowSpan={2} style={{ ...headCell, ...sumCell, fontWeight: 600, borderTop: MONTH_BORDER, borderBottom: MONTH_BORDER, borderLeft: MONTH_BORDER }}>합계</th>
              <th rowSpan={2} style={{ ...headCell, ...sumCell, fontWeight: 600, borderTop: MONTH_BORDER, borderBottom: MONTH_BORDER }} title="이월 연차">이월</th>
              <th rowSpan={2} style={{ ...headCell, ...sumCell, fontWeight: 600, borderTop: MONTH_BORDER, borderBottom: MONTH_BORDER }} title={`${year}년 확정 연차`}>확정</th>
              <th rowSpan={2} style={{ ...headCell, ...sumCell, fontWeight: 600, borderTop: MONTH_BORDER, borderBottom: MONTH_BORDER }} title="잔여 연차">잔여</th>
            </tr>
            <tr>
              {/* 주 번호에 마우스를 올리면 해당 주의 평일(월~금) 날짜 범위 표시 */}
              {MONTHS.flatMap((month) => WEEKS.map((week) => {
                const range = leaveWeekRangeLabel(year, month, week);
                const frame = weekFrame(month, week, currentWeek, { top: true, bottom: data.length === 0 });
                return (
                  <Tooltip key={`${month}-${week}`} label={range} disabled={!range} fz="xs" withArrow openDelay={100}>
                    <th
                      data-testid={`week-head-${month}-${week}`}
                      data-current-week={(currentWeek?.month === month && currentWeek.week === week) || undefined}
                      data-week-frame={frame.attr}
                      style={{ ...(week === WEEKS.length ? monthEndCell : cell), fontSize: 10, fontWeight: 400, color: "var(--mantine-color-dimmed)", background: monthBg(month, currentMonth), borderBottom: MONTH_BORDER,
                        ...frame.style }}
                    >
                      {week}
                    </th>
                  </Tooltip>
                );
              }))}
            </tr>
          </thead>
          <tbody ref={bodyRef}>
            {data.map((item, index) => (
              <AnnualLeaveRow
                key={`${year}-${item.memberId}-${item.confirmedDays}-${item.carriedDays}`}
                item={item}
                year={year}
                currentMonth={currentMonth}
                currentWeek={currentWeek}
                last={index === data.length - 1}
                admin={!!user?.admin}
                reorder={reorder}
              />
            ))}
            {loading && <SkeletonRows columns={1 + MONTHS.length * WEEKS.length + 4} />}
          </tbody>
        </table>
      </div>
      )}
      </div>
    </section>
  );
}
