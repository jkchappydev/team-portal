import { useState } from "react";
import type { ReactNode } from "react";
import { Group, Text, UnstyledButton } from "@mantine/core";

const STORAGE_PREFIX = "sidebar-collapsed:";

// 사이드바 칸(내부·외부 프로젝트, 링크)의 접힘 상태 (새로고침해도 유지, 브라우저마다 따로)
export function useSectionCollapsed(key: string): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(STORAGE_PREFIX + key) === "1");
  const toggle = () => setCollapsed((prev) => {
    const next = !prev;
    if (next) localStorage.setItem(STORAGE_PREFIX + key, "1");
    else localStorage.removeItem(STORAGE_PREFIX + key);
    return next;
  });
  return [collapsed, toggle];
}

// 접었다 펼 수 있는 칸 머리글 (노션처럼): 평소에는 이름만, 마우스를 올리면 줄 배경과 이름 옆 화살표·오른쪽 추가 버튼이 보임
// 이름(또는 화살표)을 누르면 접히고, 접히면 화살표가 오른쪽을 가리킴
export function SidebarSectionHeader({ label, collapsed, onToggle, action }: {
  label: string;
  collapsed: boolean;
  onToggle: () => void;
  action?: ReactNode;
}) {
  return (
    <Group className="sidebar-section-header" justify="space-between" mt={4} wrap="nowrap" gap={4}>
      <UnstyledButton className="sidebar-section-toggle" onClick={onToggle} aria-expanded={!collapsed}
        aria-label={`${label} ${collapsed ? "펼치기" : "접기"}`}>
        <Text size="xs" c="dimmed" span>{label}</Text>
        <svg className="sidebar-section-chevron" data-collapsed={collapsed || undefined} width="12" height="12"
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </UnstyledButton>
      {action && <div className="sidebar-section-actions">{action}</div>}
    </Group>
  );
}
