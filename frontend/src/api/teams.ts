import { apiFetch } from "./client";

// 고를 수 있는 팀 목록 (서버 설정, 팀원이 아직 없는 새 팀 포함)
export const listTeams = () => apiFetch<string[]>("/api/teams");

// 팀별 하위 팀 (하위 팀이 없는 팀은 빈 목록)
export const listSubTeams = () => apiFetch<Record<string, string[]>>("/api/teams/sub-teams");

// 맨 위 부서 이름
export const getDepartment = () => apiFetch<string>("/api/teams/department");
