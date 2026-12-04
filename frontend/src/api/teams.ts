import { apiFetch } from "./client";

// 고를 수 있는 팀 목록 (서버 설정, 팀원이 아직 없는 새 팀 포함)
export const listTeams = () => apiFetch<string[]>("/api/teams");
