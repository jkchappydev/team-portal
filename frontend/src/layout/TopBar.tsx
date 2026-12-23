import { useEffect, useState } from "react";
import { ActionIcon, Box, Group, Kbd, Menu, Text, UnstyledButton } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { Link as RouterLink } from "react-router-dom";
import { logout } from "../api/auth";
import { LogoutCountdown } from "../user/LogoutCountdown";
import type { MemberDto } from "../api/members";
import { SearchDialog } from "../documents/SearchDialog";
import { RankBadge } from "../members/RankBadge";
import { DocumentUpdatesBell } from "../notifications/DocumentUpdatesBell";
import { ProfileSettingsModal } from "../user/ProfileSettingsModal";
import { listTeams } from "../api/teams";
import { useDepartmentName } from "../members/department";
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
  const portalName = useDepartmentName(!!user);
  const departmentName = user?.department || portalName;
  const teamDisplayName = user?.team ? `${activeTeam || user.team} (${departmentName})` : departmentName;
  // 팀 이름만 (상위 부서는 옆에 작은 회색 글씨로 따로 표시)
  const shortName = user?.team ? activeTeam || user.team : departmentName;
  // 팀 바꾸기는 사이드바 관리 칸(SidebarTeamSwitch), 여기서는 지금 보는 팀만 표시
  useEffect(() => {
    const sync = () => setActiveTeam(readActiveTeam());
    window.addEventListener("portal:team-changed", sync);
    return () => window.removeEventListener("portal:team-changed", sync);
  }, []);
  useEffect(() => {
    if (!canSwitchTeam && activeTeam) writeActiveTeam(null);
  }, [canSwitchTeam, activeTeam]);
  // 팀 이름이 바뀌거나 없어진 팀이 브라우저에 골라져 있으면 지움 (서버가 등록되지 않은 팀은 거절하므로 내 팀으로 돌아감)
  useEffect(() => {
    if (!canSwitchTeam || !activeTeam) return;
    let cancelled = false;
    void listTeams().then((teams) => {
      if (!cancelled && !teams.includes(activeTeam)) writeActiveTeam(null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [canSwitchTeam, activeTeam]);
  // 노션처럼 어디서든 Ctrl/Cmd+K로 검색 창 열기
  useHotkeys([["mod+K", () => setSearching(true)]], []);

  return (
    <Group h="100%" px={{ base: "md", sm: "sm" }} gap={mobile ? 8 : "sm"} wrap="nowrap">
      {/* 좁은 화면 전용 사이드바 서랍 열기/닫기 (닫힘 ☰, 열림 «), 넓은 화면의 접기·펼치기는 사이드바 경계 가운데 손잡이(AppLayout) */}
      {mobile && (
        <ActionIcon variant="subtle" color="gray" size="lg" onClick={onToggleNav} aria-expanded={navOpened}
          aria-label={navOpened ? "메뉴 닫기" : "메뉴 열기"}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.6}
            strokeLinecap="round" strokeLinejoin="round">
            <path d={navOpened ? "M10 5 5 10l5 5 M15 5l-5 5 5 5" : "M3.5 5.5h13 M3.5 10h13 M3.5 14.5h13"} />
          </svg>
        </ActionIcon>
      )}
      {/* 포털 이름(.env.local의 NEXT_PUBLIC_PORTAL_NAME으로 그 컴퓨터에서만 바꿀 수 있음)을 누르면 메인으로 (넓은 화면은 접기 버튼과 합쳐 사이드바 폭에 맞춰 검색창이 본문 위에서 시작) */}
      <Box style={{ flex: mobile ? 1 : "none", minWidth: 0 }}>
        {user?.team ? (
          // 팀 이름 옆에 한 단계 작은 회색 글씨로 상위 부서 (괄호 없이)
          // 상위 부서가 다 안 들어가면 "문화…"처럼 잘리지 않고 통째로 다음 줄로 넘어가 감춰짐 (높이를 한 줄로 고정)
          <RouterLink to="/" title={teamDisplayName} aria-label={teamDisplayName}
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: mobile ? 6 : 8, height: mobile ? 22 : 28, overflow: "hidden",
              minWidth: 0, color: "inherit", textDecoration: "none" }}>
            <Text fw={700} size={mobile ? "sm" : "lg"} lh={mobile ? "22px" : "28px"} truncate style={{ maxWidth: "100%" }}>{shortName}</Text>
            <Text size={mobile ? "xs" : "sm"} c="dimmed" lh={mobile ? "22px" : "28px"} style={{ whiteSpace: "nowrap" }}>{departmentName}</Text>
          </RouterLink>
        ) : (
          <Text fw={700} size={mobile ? "sm" : "lg"} truncate component={RouterLink} to="/" title={teamDisplayName}
            style={{ display: "block", color: "inherit", textDecoration: "none" }}>
            {teamDisplayName}
          </Text>
        )}
      </Box>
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
      {/* 좁은 화면은 팀 이름 자리를 위해 남은 시간을 뺌 */}
      {user && !mobile && <LogoutCountdown />}
      {user && <DocumentUpdatesBell />}
      {user && (
        <Menu position="bottom-end" width={160}>
          <Menu.Target>
            <UnstyledButton className="top-user" aria-label="내 정보" style={mobile ? { paddingInline: 4 } : undefined}>
              {/* 줄 높이를 정수로 두어 이름이 소수점 위치에 놓이지 않게 함 (브라우저마다 반올림이 달라 1px씩 어긋나던 문제) */}
              <Text size="sm" truncate lh="20px">{user.name}</Text>
              {user.jobRank && <RankBadge rank={user.jobRank} style={{ cursor: "pointer", flexShrink: 0 }} />}
              {/* 좁은 화면은 팀 이름 자리를 위해 펼침 화살표를 뺌 */}
              {!mobile && (
                <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}
                  strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.6 }}>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              )}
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
