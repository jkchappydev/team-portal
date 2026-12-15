import type { ReactNode } from "react";
import { Group, Paper, Title } from "@mantine/core";

// 화면 칸 하나 (제목 + 오른쪽 바로가기 + 내용, 같은 줄의 칸끼리 높이를 맞춤)
// .glass-panel: 다크 글래스 화면에서 유리 재질·첫 등장·레이아웃 전환이 붙는 공통 칸 (index.css, motion/panelMotion.ts)
export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Paper withBorder radius="var(--radius-lg)" px={20} py={18} h="100%" component="section" aria-label={title} className="glass-panel">
      <Group justify="space-between" mb="sm">
        <Title order={2} fz={15} fw={600} className="glass-panel-title">{title}</Title>
        {action}
      </Group>
      {children}
    </Paper>
  );
}
