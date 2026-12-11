import { apiFetch } from "./client";

export type AccessEvent =
  | "LOGIN_SUCCESS"
  | "LOGIN_DENIED"
  | "LOGIN_FAILURE"
  | "LOGOUT"
  | "LINK_ACCOUNT_VIEW"
  | "LINK_ACCOUNT_LIMITED"
  | "SESSION_REJECTED";

export interface AccessLogDto {
  id: number;
  event: AccessEvent;
  memberId: number | null;
  // 조회 시점 팀원 이름 (팀원이 지워졌으면 null)
  memberName: string | null;
  email: string | null;
  // "link:3" 형태
  target: string | null;
  // 링크 제목 (링크가 지워졌으면 null)
  targetLabel: string | null;
  detail: string | null;
  ip: string | null;
  forwardedFor: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AccessLogPageDto {
  items: AccessLogDto[];
  page: number;
  totalPages: number;
  totalCount: number;
}

export interface AccessLogSearch {
  days: number;
  event: AccessEvent | null;
  warningOnly: boolean;
  memberId: number | null;
  keyword: string;
  page: number;
}

export const ACCESS_LOGS_KEY = ["admin", "access-logs"];

export function searchAccessLogs(search: AccessLogSearch): Promise<AccessLogPageDto> {
  const params = new URLSearchParams({ days: String(search.days), page: String(search.page) });
  if (search.event) params.set("event", search.event);
  if (search.warningOnly) params.set("warningOnly", "true");
  if (search.memberId !== null) params.set("memberId", String(search.memberId));
  if (search.keyword.trim()) params.set("keyword", search.keyword.trim());
  return apiFetch<AccessLogPageDto>(`/api/admin/access-logs?${params}`);
}
