import { Box, Group, Skeleton, Stack, Text } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import type { AnnualLeaveSummaryDto } from "../api/annualLeaves";
import { useActiveTeam } from "../useActiveTeam";
import { annualLeaveQuery } from "./annualLeaveQuery";

const dayFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

interface BalancePanelProps {
  year: number;
  memberId: string | null;
  previewDays: number | null;
  previewColor: string | undefined;
  replacedDays: number;
}

export function AnnualLeaveBalancePanel({ year, memberId, previewDays, previewColor, replacedDays }: BalancePanelProps) {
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
      {balance ? <AnnualLeaveGauge title={title} balance={balance} previewDays={previewDays} previewColor={previewColor} replacedDays={replacedDays} /> : (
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

function AnnualLeaveGauge({ title, balance, previewDays, previewColor, replacedDays }: {
  title: string;
  balance: AnnualLeaveSummaryDto;
  previewDays: number | null;
  previewColor: string | undefined;
  replacedDays: number;
}) {
  const { totalDays, usedDays } = balance;
  const savedDays = Math.max(0, usedDays - replacedDays);
  const projectedDays = savedDays + (previewDays ?? 0);
  const remainingDays = totalDays - projectedDays;
  const filledDays = Math.min(projectedDays, Math.max(0, totalDays));
  const savedWidth = totalDays > 0 ? Math.min(savedDays, totalDays) / totalDays * 100 : 0;
  const previewWidth = totalDays > 0 ? filledDays / totalDays * 100 - savedWidth : 0;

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
        aria-valuenow={filledDays}
        aria-valuetext={`총 ${dayFormat.format(totalDays)}일 중 ${dayFormat.format(projectedDays)}일 ${previewDays === null ? "사용" : "사용 예상"}`}
      >
        <div style={{ width: `${savedWidth}%` }} />
        {previewWidth > 0 && <div data-preview style={{ width: `${previewWidth}%`, backgroundColor: previewColor }} />}
      </Box>
      <Stack gap={2} c="var(--glass-text-2, var(--mantine-color-dimmed))">
        <Text size="xs">총 {dayFormat.format(totalDays)}일 중 {dayFormat.format(savedDays)}일 사용</Text>
        {previewDays !== null && previewDays > 0 && (
          <Text size="xs">차감 예정 {dayFormat.format(previewDays)}일</Text>
        )}
      </Stack>
    </>
  );
}
