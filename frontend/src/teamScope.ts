import type { QueryClient } from "@tanstack/react-query";

const KEY = "portal.activeTeam";

export function readActiveTeam(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function writeActiveTeam(team: string | null): void {
  try {
    if (team) localStorage.setItem(KEY, team);
    else localStorage.removeItem(KEY);
  } catch { /* 저장소를 못 쓰는 환경에서는 현재 화면만 사용 */ }
  window.dispatchEvent(new CustomEvent("portal:team-changed"));
}

// 팀을 바꾸면 받아 둔 조회 결과를 모두 비우고 새 팀으로 다시 받음 (로그인 정보는 그대로)
// 팀은 요청 머리글로만 가서 쿼리 키에 팀이 빠진 화면도 이전 팀 내용이 남지 않음
export function resetQueriesOnTeamChange(queryClient: QueryClient): () => void {
  const reset = () => void queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
  window.addEventListener("portal:team-changed", reset);
  return () => window.removeEventListener("portal:team-changed", reset);
}
