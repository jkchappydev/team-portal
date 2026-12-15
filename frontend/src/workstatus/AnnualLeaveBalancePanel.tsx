import { Box, Group, Skeleton, Stack, Text } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import type { AnnualLeaveSummaryDto } from "../api/annualLeaves";
import type { WorkStatusDto } from "../api/workStatuses";
import { todayString } from "../wbs/wbsTree";
import { useActiveTeam } from "../useActiveTeam";
import { annualLeaveQuery } from "./annualLeaveQuery";
import { leaveChange } from "./leaveChange";

const dayFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

type LeaveItem = Pick<WorkStatusDto, "type" | "startDate" | "endDate">;

interface BalancePanelProps {
  year: number;
  memberId: string | null;
  // 저장하면 사라지는 기존 등록 건 (수정 중인 항목, 다른 대상자로 바꾸면 없음)
  replaced: LeaveItem | null;
  // 입력 중인 근무 상황 (종류를 고르기 전이면 없음)
  next: LeaveItem | null;
  // 늘어나는 차감 구간 색 (고른 근무 종류 색)
  previewColor: string | undefined;
}

export function AnnualLeaveBalancePanel({ year, memberId, replaced, next, previewColor }: BalancePanelProps) {
  const team = useActiveTeam();
  const { data, isPending, isError } = useQuery({
    ...annualLeaveQuery(year, team),
    enabled: memberId !== null,
    staleTime: 30_000,
  });
  const balance = memberId === null ? undefined : data?.find((item) => item.memberId === Number(memberId));
  const title = `${year}년 잔여 연차`;

  return (
    <Stack component="section" className="ws-leave-balance" aria-label="잔여 연차" gap={8}>
      {balance ? <AnnualLeaveGauge title={title} balance={balance} replaced={replaced} next={next} year={year} previewColor={previewColor} /> : (
        <>
          <Text component="h3" size="sm" fw={500} m={0}>{title}</Text>
          {!memberId ? <Text size="xs" c="dimmed">대상자를 선택해 주세요.</Text>
            : isPending ? <Stack gap={6} role="status" aria-label="연차 조회 중">
              <Skeleton height={5} animate={false} />
              <Skeleton height={12} width="65%" animate={false} />
            </Stack>
            : isError ? <Text size="xs" c="dimmed" role="status">연차 정보를 불러오지 못했습니다.</Text>
            : <Text size="xs" c="dimmed">대상자의 연차 정보가 없습니다.</Text>}
        </>
      )}
    </Stack>
  );
}

function AnnualLeaveGauge({ title, balance, replaced, next, year, previewColor }: {
  title: string;
  balance: AnnualLeaveSummaryDto;
  replaced: LeaveItem | null;
  next: LeaveItem | null;
  year: number;
  previewColor: string | undefined;
}) {
  const { totalDays } = balance;
  // 오늘까지는 사용한 날, 이후는 쓸 날로 나눠 계산 (브라우저 날짜 기준)
  const { usedDays, deductDays, returnDays, projectedDays } = leaveChange({ balance, replaced, next, year, today: todayString() });
  const remainingDays = totalDays - projectedDays;
  const changed = deductDays > 0 || returnDays > 0 || projectedDays !== balance.usedDays;
  // 사용 → 반환 예정 → 차감 예정 순으로 쌓고 총 연차를 넘는 부분은 자름
  let left = Math.max(0, totalDays);
  const take = (days: number) => {
    const width = Math.min(Math.max(0, days), left);
    left -= width;
    return totalDays > 0 ? width / totalDays * 100 : 0;
  };
  const usedWidth = take(usedDays);
  const returnWidth = take(returnDays);
  const deductWidth = take(deductDays);

  return (
    <>
      <Group justify="space-between" align="baseline" gap={8}>
        <Text component="h3" size="sm" fw={500} m={0}>{title}</Text>
        <Text size="md" fw={600} className="ws-leave-remaining" aria-live="polite" data-overdrawn={remainingDays < 0 || undefined}>
          {dayFormat.format(remainingDays)}일
        </Text>
      </Group>
      <Box
        className="ws-leave-gauge"
        role="meter"
        aria-label="연차 사용량"
        aria-valuemin={0}
        aria-valuemax={totalDays > 0 ? totalDays : 1}
        aria-valuenow={Math.min(Math.max(0, projectedDays), Math.max(0, totalDays))}
        aria-valuetext={`총 ${dayFormat.format(totalDays)}일 중 ${dayFormat.format(projectedDays)}일 ${changed ? "사용 예상" : "사용"}`}
      >
        <div style={{ width: `${usedWidth}%` }} />
        {/* 반환 예정은 근무 종류 색과 겹치지 않게 청록 사선 무늬 (index.css .ws-leave-gauge) */}
        {returnWidth > 0 && <div data-preview="return" style={{ width: `${returnWidth}%` }} />}
        {deductWidth > 0 && <div data-preview="deduct" style={{ width: `${deductWidth}%`, backgroundColor: previewColor }} />}
      </Box>
      <Stack gap={2} c="var(--glass-text-2, var(--mantine-color-dimmed))">
        <Text size="xs">총 {dayFormat.format(totalDays)}일 중 {dayFormat.format(usedDays)}일 사용</Text>
        {deductDays > 0 && <Text size="xs">{replaced ? "추가 차감 예정" : "차감 예정"} {dayFormat.format(deductDays)}일</Text>}
        {returnDays > 0 && <Text size="xs">반환 예정 {dayFormat.format(returnDays)}일</Text>}
      </Stack>
    </>
  );
}
