import { useActiveTeam } from "../useActiveTeam";
import { useCurrentUser } from "../user/currentUser";

// 팀 전용 메뉴를 쓰는 팀 (모니터링은 서버를 다루는 개발팀만)
const MONITORING_TEAMS = ["개발팀"];

// 개발자 권한을 새로 줄 수 있는 부서 (빼는 것은 부서와 상관없이 가능)
const DEVELOPER_TEAMS = ["개발팀"];

export function canGrantDeveloper(team: string | null | undefined): boolean {
  return !!team && DEVELOPER_TEAMS.includes(team);
}

export function showsMonitoring(team: string | null): boolean {
  return team !== null && MONITORING_TEAMS.includes(team);
}

// 지금 보고 있는 팀: 상단에서 고른 팀, 고르지 않았으면 내 팀
export function useViewedTeam(): string | null {
  const activeTeam = useActiveTeam();
  const { user } = useCurrentUser();
  return activeTeam || user?.team || null;
}
