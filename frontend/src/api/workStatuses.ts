import { apiFetch } from "./client";

export type WorkStatusType = "LEAVE" | "HALF_DAY" | "QUARTER_DAY" | "OFFICIAL_LEAVE" | "BUSINESS_TRIP" | "OUTSIDE_WORK" | "OTHER";
export type HalfDayPeriod = "AM" | "PM";

export interface WorkStatusDto {
  id: number;
  memberId: number;
  memberName: string;
  type: WorkStatusType;
  startDate: string;
  endDate: string;
  halfDayPeriod: HalfDayPeriod | null;
  startTime: string | null;
  endTime: string | null;
  place: string | null;
  content: string | null;
  label: string;
}

export interface WorkStatusRequest {
  memberId: number;
  type: WorkStatusType;
  startDate: string;
  endDate: string;
  halfDayPeriod: HalfDayPeriod | null;
  startTime: string | null;
  endTime: string | null;
  place: string | null;
  content: string | null;
}

export interface WorkStatusSnapshotDto {
  label: string;
  startDate: string;
  endDate: string;
}

// 근무 상황 변경 이력 한 건 (등록은 after, 삭제는 before만 있음, 알 수 없는 값은 null)
export interface WorkStatusHistoryDto {
  id: string;
  action: "CREATED" | "UPDATED" | "DELETED";
  actorName: string | null;
  changedAt: string;
  before: WorkStatusSnapshotDto | null;
  after: WorkStatusSnapshotDto | null;
}

// 근무 상황 한 건의 이력
export function getWorkStatusHistory(id: number): Promise<WorkStatusHistoryDto[]> {
  return apiFetch<WorkStatusHistoryDto[]>(`/api/work-statuses/${id}/history`);
}

// 대상자의 최근 이력 (삭제된 근무 상황 포함)
export function getMemberWorkStatusHistory(memberId: number): Promise<WorkStatusHistoryDto[]> {
  return apiFetch<WorkStatusHistoryDto[]>(`/api/work-statuses/history?memberId=${memberId}`);
}

export function listWorkStatuses(year: number, month: number): Promise<WorkStatusDto[]> {
  return apiFetch<WorkStatusDto[]>(`/api/work-statuses?year=${year}&month=${month}`);
}

export function createWorkStatus(body: WorkStatusRequest): Promise<WorkStatusDto> {
  return apiFetch<WorkStatusDto>("/api/work-statuses", { method: "POST", body: JSON.stringify(body) });
}

export function updateWorkStatus(id: number, body: WorkStatusRequest): Promise<WorkStatusDto> {
  return apiFetch<WorkStatusDto>(`/api/work-statuses/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

export function deleteWorkStatus(id: number): Promise<void> {
  return apiFetch<void>(`/api/work-statuses/${id}`, { method: "DELETE" });
}
