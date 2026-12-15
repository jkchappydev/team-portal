import { useState } from "react";
import type { ReactNode } from "react";
import { ActionIcon, Box, Button, Group, Popover, Text, UnstyledButton } from "@mantine/core";
import { ChevronLineIcon } from "../documents/DefaultIcons";
import { currentWeek, monthWeeks, weekDates } from "./week";

const DAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"];

interface Props {
  // 지금 보고 있는 주의 월요일 (YYYY-MM-DD)
  week: string;
  onSelect: (week: string) => void;
  // 선택 창을 여는 대상 (주 이름과 기간)
  children: ReactNode;
}

// 주 이름을 누르면 달력에서 원하는 주(줄)를 골라 바로 이동하는 작은 선택 창 (근무 상황표 MonthPicker와 같은 모양)
export function WeekPicker({ week, onSelect, children }: Props) {
  const [opened, setOpened] = useState(false);
  const [view, setView] = useState(() => monthOf(week));
  const thisWeek = currentWeek();

  const open = () => {
    // 열 때마다 보고 있는 주가 든 달부터 보여 줌
    setView(monthOf(week));
    setOpened((v) => !v);
  };
  const moveMonth = (delta: number) => setView(({ year, month }) => {
    const d = new Date(year, month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });
  const select = (next: string) => {
    onSelect(next);
    setOpened(false);
  };

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" width={280} shadow="md" withinPortal>
      <Popover.Target>
        <UnstyledButton onClick={open} aria-label="주 선택" aria-haspopup="dialog" aria-expanded={opened} className="page-row week-picker-target" px={6}
          style={{ borderRadius: "var(--radius-sm)", minWidth: 0 }}>
          {children}
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Group justify="space-between" mb={6}>
          <ActionIcon variant="subtle" color="gray" aria-label="이전 달" onClick={() => moveMonth(-1)}><ChevronLineIcon direction="left" size={16} /></ActionIcon>
          <Text fw={700}>{view.year}년 {view.month}월</Text>
          <ActionIcon variant="subtle" color="gray" aria-label="다음 달" onClick={() => moveMonth(1)}><ChevronLineIcon direction="right" size={16} /></ActionIcon>
        </Group>
        <Box style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }} mb={2}>
          {DAY_NAMES.map((name) => (
            <Text key={name} size="xs" c="dimmed" ta="center" fw={500}>{name}</Text>
          ))}
        </Box>
        {/* 한 줄이 한 주: 누르면 그 주로 이동, 보고 있는 주는 진하게, 이번 주는 옅게 */}
        <Box style={{ display: "grid", gap: 2 }}>
          {monthWeeks(view.year, view.month).map((monday) => {
            const selected = monday === week;
            const current = monday === thisWeek;
            return (
              <UnstyledButton key={monday} onClick={() => select(monday)} aria-pressed={selected}
                aria-label={`${monday} 주로 이동`} className="week-picker-row" data-selected={selected || undefined}
                data-current={current || undefined}>
                {weekDates(monday).map((d, i) => (
                  <Text key={i} span size="sm" ta="center"
                    c={selected ? undefined : d.getMonth() + 1 !== view.month || i >= 5 ? "dimmed" : undefined}>
                    {d.getDate()}
                  </Text>
                ))}
              </UnstyledButton>
            );
          })}
        </Box>
        <Button fullWidth size="xs" variant="default" mt="xs" onClick={() => select(thisWeek)}>이번 주</Button>
      </Popover.Dropdown>
    </Popover>
  );
}

function monthOf(week: string) {
  // 주 이름과 같은 기준: 그 주 목요일이 든 달
  const thursday = weekDates(week)[3];
  return { year: thursday.getFullYear(), month: thursday.getMonth() + 1 };
}
