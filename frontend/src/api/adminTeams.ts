import { apiFetch } from "./client";

// 팀 관리 화면의 팀 한 줄 (memberCount: 그 팀·소속의 부서원 수)
export interface AdminSubTeamDto {
  id: number;
  name: string;
  memberCount: number;
}

export interface AdminTeamDto {
  id: number;
  name: string;
  memberCount: number;
  subTeams: AdminSubTeamDto[];
}

export const ADMIN_TEAMS_KEY = ["admin", "teams"];

// 바꾸는 요청은 모두 바뀐 뒤의 전체 목록을 돌려줌
const send = (path: string, method: string, body?: unknown) =>
  apiFetch<AdminTeamDto[]>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const listAdminTeams = () => apiFetch<AdminTeamDto[]>("/api/admin/teams");
export const createTeam = (name: string) => send("/api/admin/teams", "POST", { name });
export const renameTeam = (id: number, name: string) => send(`/api/admin/teams/${id}`, "PATCH", { name });
export const deleteTeam = (id: number) => send(`/api/admin/teams/${id}`, "DELETE");
export const moveTeam = (id: number, index: number) => send(`/api/admin/teams/${id}/position`, "PATCH", { index });
export const createSubTeam = (teamId: number, name: string) => send(`/api/admin/teams/${teamId}/sub-teams`, "POST", { name });
export const renameSubTeam = (id: number, name: string) => send(`/api/admin/teams/sub-teams/${id}`, "PATCH", { name });
export const deleteSubTeam = (id: number) => send(`/api/admin/teams/sub-teams/${id}`, "DELETE");
export const moveSubTeam = (id: number, index: number) => send(`/api/admin/teams/sub-teams/${id}/position`, "PATCH", { index });

// 맨 위 부서 이름 수정 (바뀐 이름을 돌려줌)
export const renameDepartment = (name: string) =>
  apiFetch<string>("/api/admin/teams/department", { method: "PATCH", body: JSON.stringify({ name }) });
