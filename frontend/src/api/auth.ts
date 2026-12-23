import { apiFetch } from "./client";
import type { JobRank } from "./members";
export interface AuthMe {
  email: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  memberId: number | null;
  memberName: string | null;
  admin: boolean;
  // 승인됐지만 비활성으로 바뀐 팀원이면 false
  active?: boolean;
  // 부서·직책을 아직 입력하지 않았으면 false (내 정보 입력 화면 표시)
  profileComplete?: boolean;
  // 본인이 고른 프로필 색·이미지 (없으면 null)
  profileColor?: string | null;
  profileImageUrl?: string | null;
  // 개발자 권한 (다른 사람의 개발자 권한을 주거나 뺄 수 있음)
  developer?: boolean;
  // 직책 (사이드바 이름 옆에 표시, 아직 입력 전이면 null)
  jobRank?: JobRank | null;
  team?: string | null;
  department?: string | null;
}
export const getMe = () => apiFetch<AuthMe>("/api/auth/me");
export const endSession = () => apiFetch<void>("/api/auth/logout", { method: "POST" });
// 자동 로그아웃까지 남은 시간과 연장 가능 여부 (로그인 후 최대 기간에 닿으면 연장할 수 없음)
export interface SessionStatus {
  remainingMs: number;
  extendable: boolean;
}
export const getSession = () => apiFetch<SessionStatus>("/api/auth/session");
export const extendSession = () => apiFetch<SessionStatus>("/api/auth/session/extend", { method: "POST" });
export async function logout() {
  await endSession();
  window.location.assign("/");
}
