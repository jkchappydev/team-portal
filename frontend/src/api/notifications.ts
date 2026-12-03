import { apiFetch } from "./client";
import type { DocumentSummaryDto } from "./documents";

// 수정 알림 한 건 (mentioned: 다른 팀원이 본문에서 @로 나를 언급해 온 알림)
export interface DocumentUpdateDto extends DocumentSummaryDto {
  mentioned: boolean;
}

// 다른 팀원이 수정했거나 나를 @언급했고 내가 아직 확인하지 않은 페이지 (최근순, 프로젝트별 알림 설정 적용)
export function listDocumentUpdates(): Promise<DocumentUpdateDto[]> {
  return apiFetch<DocumentUpdateDto[]>("/api/notifications/document-updates");
}

// 내가 마지막으로 확인한 뒤 다른 사람이 바꾼 블록 ID (확인 처리 전에 불러야 함)
export function listUnreadChanges(id: number): Promise<string[]> {
  return apiFetch<string[]>(`/api/documents/${id}/unread-changes`);
}

// 읽음 여부와 상관없이 마지막으로 고친 무렵 바뀐 블록 ID (메인 최근 수정된 게시글용)
export function listRecentChanges(id: number): Promise<string[]> {
  return apiFetch<string[]>(`/api/documents/${id}/recent-changes`);
}

// leaving: 페이지를 떠나는 중이면 브라우저가 페이지를 내려도 요청을 끝까지 보냄
export function markDocumentRead(id: number, leaving = false): Promise<void> {
  return apiFetch<void>(`/api/documents/${id}/read`, { method: "POST", keepalive: leaving });
}

export type WorkStatusNoticeAction = "CREATED" | "UPDATED" | "DELETED";

// 근무 상황 변경 알림 한 건 (label: 바뀐 뒤 표기, 삭제면 지운 항목 표기)
export interface WorkStatusNoticeDto {
  id: number;
  action: WorkStatusNoticeAction;
  label: string;
  startDate: string;
  endDate: string;
  actorName: string;
  createdAt: string;
}

// enabled: 알림을 받는 팀원(팀장 이상·개발자)인지
export interface WorkStatusNoticeListDto {
  enabled: boolean;
  items: WorkStatusNoticeDto[];
}

// 다른 팀원이 바꾼 근무 상황 중 아직 확인하지 않은 것 (최근순)
export function listWorkStatusNotices(): Promise<WorkStatusNoticeListDto> {
  return apiFetch<WorkStatusNoticeListDto>("/api/notifications/work-status");
}

export function markWorkStatusNoticeRead(id: number): Promise<void> {
  return apiFetch<void>(`/api/notifications/work-status/${id}/read`, { method: "POST" });
}

// 근무 상황 변경 알림을 모두 확인 처리 (목록에서 모두 지움)
export function markAllWorkStatusNoticesRead(): Promise<void> {
  return apiFetch<void>("/api/notifications/work-status/read-all", { method: "POST" });
}

// 받은 주간보고 작성 요청 알림 한 건 (weekStart: 작성할 주의 월요일)
export interface WeeklyReportReminderDto {
  id: number;
  weekStart: string;
  senderName: string;
  createdAt: string;
}

// 아직 확인하지 않은 주간보고 작성 요청 (최근순, 그 주 보고를 제출하면 빠짐)
export function listWeeklyReportReminders(): Promise<WeeklyReportReminderDto[]> {
  return apiFetch<WeeklyReportReminderDto[]>("/api/notifications/weekly-report");
}

export function markWeeklyReportReminderRead(id: number): Promise<void> {
  return apiFetch<void>(`/api/notifications/weekly-report/${id}/read`, { method: "POST" });
}

export function markAllWeeklyReportRemindersRead(): Promise<void> {
  return apiFetch<void>("/api/notifications/weekly-report/read-all", { method: "POST" });
}

// 수정 알림을 모두 확인 처리 (목록에서 모두 지움)
export function markAllDocumentUpdatesRead(): Promise<void> {
  return apiFetch<void>("/api/notifications/document-updates/read-all", { method: "POST" });
}
