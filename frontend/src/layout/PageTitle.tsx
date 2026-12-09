import { Group, Title, type GroupProps } from "@mantine/core";
import type { ReactNode } from "react";

// 메뉴 화면 제목: 모든 화면이 같은 크기·굵기로 보이게 하나로 둠
export function PageTitle({ children }: { children: ReactNode }) {
  return <Title order={1} className="page-title">{children}</Title>;
}

// 메뉴 화면 머리 줄: 버튼이 있든 없든 높이를 버튼(36px)에 맞춰 제목 세로 위치를 화면마다 같게
export function PageHeader({ className, ...props }: GroupProps) {
  return <Group justify="space-between" gap="sm" wrap="wrap" {...props} className={["page-header", className].filter(Boolean).join(" ")} />;
}

// 메뉴 화면 내용 최대 폭: 화면마다 달랐던 폭을 가장 넓은 부서 관리(980 + 32 + 400) 기준으로 통일
export const PAGE_MAX_WIDTH = 1412;
