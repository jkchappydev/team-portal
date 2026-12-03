import { Group, Stack, Text, UnstyledButton } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { markAllWeeklyReportRemindersRead, markWeeklyReportReminderRead } from "../api/notifications";
import type { WeeklyReportReminderDto } from "../api/notifications";
import { weekRange } from "../weekly/week";
import { formatRelative } from "./updateFormat";
import { WEEKLY_REPORT_REMINDERS_KEY } from "./useMarkDocumentRead";

// 알림 종 안의 "주간보고 작성 요청" 칸 (받은 요청이 있을 때만 보임)
// 누르면 그 알림을 확인 처리하고 해당 주 내 보고 작성 화면으로 이동
export function WeeklyReportReminders({ items, onNavigate }: { items: WeeklyReportReminderDto[]; onNavigate: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: WEEKLY_REPORT_REMINDERS_KEY });
  const readOne = useMutation({ mutationFn: markWeeklyReportReminderRead, onSettled: refresh });
  const readAll = useMutation({ mutationFn: markAllWeeklyReportRemindersRead, onSettled: refresh });

  return (
    <>
      <Group px="sm" py={8} justify="space-between"
        style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}>
        <Text size="sm" fw={600}>주간업무 작성 요청</Text>
        <UnstyledButton className="notice-clear" disabled={readAll.isPending} onClick={() => readAll.mutate()}>모두 삭제</UnstyledButton>
      </Group>
      <Stack gap={0} p={4}>
        {items.map((reminder) => (
          <UnstyledButton
            key={reminder.id}
            className="update-item"
            px="xs"
            py={6}
            onClick={() => {
              readOne.mutate(reminder.id);
              onNavigate();
              navigate(`/weekly-report/write?week=${reminder.weekStart}`);
            }}
          >
            {/* 두 달에 걸친 주는 주차 이름이 길어 잘리므로, 어느 주인지는 아래 줄의 날짜 범위로 표시 */}
            <Text size="sm" truncate>주간업무를 작성해 주세요</Text>
            <Text size="xs" c="dimmed" truncate>
              {weekRange(reminder.weekStart, false)} · {reminder.senderName || "알 수 없음"} · {formatRelative(reminder.createdAt)}
            </Text>
          </UnstyledButton>
        ))}
      </Stack>
    </>
  );
}
