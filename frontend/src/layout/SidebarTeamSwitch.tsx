import { useEffect, useState } from "react";
import { Modal, Stack, Text, UnstyledButton } from "@mantine/core";
import { listTeams } from "../api/teams";
import { writeActiveTeam } from "../teamScope";
import { showToast } from "../toast/toastStore";
import { SidebarMenuLink } from "./SidebarMenuLink";
import { SwitchIcon } from "./SidebarIcons";
import { useViewedTeam } from "./teamMenus";

// 관리 칸의 팀 페이지 이동: 누르면 팀 고르는 창이 열리고, 고른 팀으로 팀 스페이스·근무 상황 등이 바뀜 (관리자·개발자만)
// 줄 오른쪽에 팀 이름을 두면 "그 팀으로 이동"인지 "지금 그 팀"인지 헷갈려 두지 않음 (지금 팀은 창 안의 체크 표시)
export function SidebarTeamSwitch() {
  const viewedTeam = useViewedTeam();
  const [opened, setOpened] = useState(false);
  // 창을 연 순간의 팀을 체크 표시 기준으로 고정 (팀을 고르면 바로 바뀌는데, 닫히는 동안 체크가 새 팀으로 옮겨 가는 잔상 방지)
  const [shownCurrent, setShownCurrent] = useState<string | null>(null);
  const open = () => {
    setShownCurrent(viewedTeam);
    setOpened(true);
  };
  // 팀원이 아직 없는 새 팀도 고를 수 있게 서버의 팀 목록을 씀 (창을 열 때마다 새로 받음)
  const [teams, setTeams] = useState<string[]>([]);
  useEffect(() => {
    if (!opened) return;
    void listTeams().then(setTeams).catch(() => setTeams([]));
  }, [opened]);

  const choose = (team: string) => {
    writeActiveTeam(team);
    setOpened(false);
    // 다른 팀을 골랐을 때만 알림 (지금 팀을 다시 누르면 그냥 닫기)
    if (team !== shownCurrent) showToast("이동했습니다.");
  };

  return (
    <>
      <SidebarMenuLink label="팀 페이지 이동" icon={<SwitchIcon />} onClick={open} pressed={opened} />
      <Modal opened={opened} onClose={() => setOpened(false)} title="팀 페이지 이동" size="xs" centered>
        <Stack gap={6}>
          {teams.map((team) => {
            const current = team === shownCurrent;
            return (
              <UnstyledButton key={team} className="team-switch-option" data-current={current || undefined}
                aria-current={current || undefined} onClick={() => choose(team)}>
                <Text size="sm" fw={current ? 600 : 400}>{team}</Text>
                {/* 지금 보는 팀은 체크 표시 (짧은 왼쪽 획과 긴 오른쪽 획의 비대칭 체크) */}
                {current && (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                    strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="현재 팀"
                    style={{ color: "var(--mantine-primary-color-filled)", flexShrink: 0 }}>
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                )}
              </UnstyledButton>
            );
          })}
        </Stack>
      </Modal>
    </>
  );
}
