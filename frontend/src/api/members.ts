import { apiFetch } from "./client";

export type JobRank = "EXECUTIVE" | "HEAD" | "TEAM_LEAD" | "RESPONSIBLE" | "SENIOR";
export const JOB_RANKS: { value: JobRank; label: string }[] = [
  { value: "EXECUTIVE", label: "상무" }, { value: "HEAD", label: "본부장" }, { value: "TEAM_LEAD", label: "팀장" },
  { value: "RESPONSIBLE", label: "책임" }, { value: "SENIOR", label: "선임" },
];

export interface MemberDto {
  id: number;
  name: string;
  active: boolean;
  admin?: boolean;
  // 개발자 권한 (DB에서만 지정, 화면에서 권한을 바꾸거나 삭제할 수 없음)
  developer?: boolean;
  email?: string | null;
  department?: string | null;
  // 부서 아래 팀 (정하지 않았으면 null)
  team?: string | null;
  // 팀 아래 하위 팀 (소속 표시용, 없으면 null)
  subTeam?: string | null;
  jobRank?: JobRank | null;
  phone?: string | null;
  extension?: string | null;
  // 로그인한 본인 정보에만 채워짐 (보는 사람 표시에 실어 보냄)
  profileColor?: string | null;
  profileImageUrl?: string | null;
}

export function listMembers(includeInactive: boolean): Promise<MemberDto[]> {
  return apiFetch<MemberDto[]>(`/api/members?includeInactive=${includeInactive}`);
}

// phone, extension: 빈 문자열이면 지움
export function updateMember(id: number, patch: {
  name?: string; active?: boolean; department?: string; team?: string; subTeam?: string; jobRank?: JobRank; phone?: string; extension?: string;
}): Promise<MemberDto> {
  return apiFetch<MemberDto>(`/api/members/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

// 퇴사자 등을 팀원 목록에서 삭제 (작성 기록·근무 상황·연차 기록은 그대로 남음)
export function deleteMember(id: number): Promise<void> {
  return apiFetch<void>(`/api/members/${id}`, { method: "DELETE" });
}

// 부서원 관리에서 다른 팀·소속 아래로 끌어 놓기 (team null = 팀 미지정, beforeId null = 맨 뒤)
export function placeMember(id: number, team: string | null, subTeam: string | null, beforeId: number | null): Promise<void> {
  return apiFetch<void>(`/api/members/${id}/placement`, { method: "PATCH", body: JSON.stringify({ team, subTeam, beforeId }) });
}

export function moveMember(id: number, beforeId: number | null): Promise<void> {
  return apiFetch<void>(`/api/members/${id}/position`, { method: "PATCH", body: JSON.stringify({ beforeId }) });
}
