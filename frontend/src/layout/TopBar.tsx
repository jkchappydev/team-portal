import { useEffect, useState } from "react";
import { ActionIcon, Box, Group, Kbd, Menu, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { Link as RouterLink } from "react-router-dom";
import { logout } from "../api/auth";
import type { MemberDto } from "../api/members";
import { SearchDialog } from "../documents/SearchDialog";
import { RankBadge } from "../members/RankBadge";
import { DocumentUpdatesBell } from "../notifications/DocumentUpdatesBell";
import { ProfileSettingsModal } from "../user/ProfileSettingsModal";
import { listMembers } from "../api/members";
import { readActiveTeam, writeActiveTeam } from "../teamScope";

interface Props {
  user: MemberDto | null;
  mobile: boolean;
  navOpened: boolean;
  onToggleNav: () => void;
}

const SEARCH_ICON = (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}
    strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);

// 화면 맨 위 한 줄: 포털 이름, 검색, 수정 알림, 내 정보(설정·로그아웃)
export function TopBar({ user, mobile, navOpened, onToggleNav }: Props) {
  const [searching, setSearching] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTeam, setActiveTeam] = useState<string | null>(readActiveTeam());
  const canSwitchTeam = !!user?.admin || !!user?.developer;
  const portalName = process.env.NEXT_PUBLIC_PORTAL_NAME || "개발팀";
  const departmentName = user?.department || portalName;
  const teamDisplayName = user?.team ? `${activeTeam || user.team}(${departmentName})` : departmentName;
  const [members, setMembers] = useState<Awaited<ReturnType<typeof listMembers>>>([]);
  useEffect(() => {
    if (!canSwitchTeam) return;
    void listMembers(false).then(setMembers).catch(() => setMembers([]));
  }, [canSwitchTeam]);
  const teams = [...new Set(members.map((member) => member.team).filter((team): team is string => !!team))].sort((a, b) => a.localeCompare(b, "ko"));
  useEffect(() => {
    const sync = () => setActiveTeam(readActiveTeam());
    window.addEventListener("portal:team-changed", sync);
    return () => window.removeEventListener("portal:team-changed", sync);
  }, []);
  useEffect(() => {
    if (!canSwitchTeam && activeTeam) writeActiveTeam(null);
  }, [canSwitchTeam, activeTeam]);
  // 노션처럼 어디서든 Ctrl/Cmd+K로 검색 창 열기
  useHotkeys([["mod+K", () => setSearching(true)]], []);

  return (
    <Group h="100%" px={{ base: "md", sm: "sm" }} gap="sm" wrap="nowrap">
      {/* 사이드바 열기/닫기: 좁은 화면은 서랍(닫힘 ☰, 열림 «), 넓은 화면은 접기·펼치기(Ctrl+\) */}
      <Tooltip label={`${navOpened ? "사이드바 접기" : "사이드바 펼치기"} (Ctrl + \\)`} withArrow disabled={mobile}>
        <ActionIcon variant="subtle" color="gray" size="lg" onClick={onToggleNav} aria-expanded={navOpened}
          aria-label={mobile ? (navOpened ? "메뉴 닫기" : "메뉴 열기") : (navOpened ? "사이드바 접기" : "사이드바 펼치기")}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.6}
            strokeLinecap="round" strokeLinejoin="round">
            <path d={navOpened ? "M10 5 5 10l5 5 M15 5l-5 5 5 5" : "M3.5 5.5h13 M3.5 10h13 M3.5 14.5h13"} />
          </svg>
        </ActionIcon>
      </Tooltip>
      {/* 포털 이름(.env.local의 NEXT_PUBLIC_PORTAL_NAME으로 그 컴퓨터에서만 바꿀 수 있음)을 누르면 메인으로 (넓은 화면은 접기 버튼과 합쳐 사이드바 폭에 맞춰 검색창이 본문 위에서 시작) */}
      <Box style={{ flex: mobile ? 1 : "none", minWidth: 0 }}>
        <Text fw={700} size={mobile ? "md" : "lg"} truncate component={RouterLink} to="/"
          style={{ display: "block", color: "inherit", textDecoration: "none" }}>
          {teamDisplayName}
        </Text>
      </Box>
      {canSwitchTeam && (
        <Menu position="bottom-start" withinPortal>
          <Menu.Target>
            <UnstyledButton aria-label={`팀 공간 선택 (${activeTeam || user?.team || "팀 선택"})`} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, color: "var(--mantine-color-dimmed)" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            {teams.map((team) => <Menu.Item key={team} onClick={() => writeActiveTeam(team)}>{team}</Menu.Item>)}
          </Menu.Dropdown>
        </Menu>
      )}
      {!mobile && (
        <Group justify="center" style={{ flex: 1, minWidth: 0 }}>
          <UnstyledButton className="top-search" aria-label="검색" onClick={() => setSearching(true)}>
            {SEARCH_ICON}
            <Text size="sm" c="dimmed" style={{ flex: 1 }}>검색</Text>
            <Kbd size="xs">Ctrl + K</Kbd>
          </UnstyledButton>
        </Group>
      )}
      {/* 오른쪽 아이콘·내 정보 묶음 (아이콘 자체 여백이 있어 간격을 좁게 둠) */}
      <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
      {mobile && (
        <ActionIcon variant="subtle" color="gray" size="lg" aria-label="검색" onClick={() => setSearching(true)}>
          {SEARCH_ICON}
        </ActionIcon>
      )}
      {user && <DocumentUpdatesBell />}
      {user && (
        <Menu position="bottom-end" width={160}>
          <Menu.Target>
            <UnstyledButton className="top-user" aria-label="내 정보">
              {/* 줄 높이를 정수로 두어 이름이 소수점 위치에 놓이지 않게 함 (브라우저마다 반올림이 달라 1px씩 어긋나던 문제) */}
              <Text size="sm" truncate lh="20px">{user.name}</Text>
              {user.jobRank && <RankBadge rank={user.jobRank} style={{ cursor: "pointer", flexShrink: 0 }} />}
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}
                strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.6 }}>
                <path d="m6 9 6 6 6-6" />
              </svg>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item onClick={() => setSettingsOpen(true)}>설정</Menu.Item>
            <Menu.Item onClick={() => void logout()}>로그아웃</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
      </Group>
      <SearchDialog opened={searching} onClose={() => setSearching(false)} />
      {user && <ProfileSettingsModal user={user} opened={settingsOpen} onClose={() => setSettingsOpen(false)} />}
    </Group>
  );
}
