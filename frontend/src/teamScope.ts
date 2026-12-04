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
