import { apiFetch } from "./client";
import type { JobRank } from "./members";

// 보고 항목 한 줄: 프로젝트(없으면 null), 내용, 진행률(0~100, 계획 항목은 null),
// 연결된 페이지(작성 화면 오른쪽 목록에서 가져온 항목만, 조회 화면에서 눌러 이동)
export interface WeeklyReportItem {
  spaceId: number | null;
  content: string;
  progress: number | null;
  documentId: number | null;
}

// NONE: 아직 저장 안 함 · DRAFT: 임시 저장 · SUBMITTED: 제출
export type WeeklyReportStatus = "NONE" | "DRAFT" | "SUBMITTED";

export interface EditedPage {
  id: number;
  title: string;
  icon: string | null;
  spaceId: number;
}

// 기간이 이번 주에 걸친 내 담당 일정(WBS) 작업
export interface MyWbsTask {
  id: number;
  name: string;
  progress: number;
  documentId: number;
  spaceId: number;
}

export interface MyWeeklyReport {
  weekStart: string;
  status: WeeklyReportStatus;
  submittedAt: string | null;
  updatedAt: string | null;
  done: WeeklyReportItem[];
  plan: WeeklyReportItem[];
  issue: string | null;
  // 지난주 내 보고의 이번 주 진행 사항
  previousDone: WeeklyReportItem[];
  wbsTasks: MyWbsTask[];
  // 이번 주에 내가 마지막으로 수정한 페이지 (최근 20개)
  editedPages: EditedPage[];
}

export interface MemberWeeklyReport {
  memberId: number;
  name: string;
  jobRank: JobRank | null;
  // ACTIVE: 재직 · INACTIVE: 비활성 · DELETED: 퇴사 (재직 팀원에게만 알림 보내기, 퇴사자는 퇴사한 주까지만 포함)
  memberState: "ACTIVE" | "INACTIVE" | "DELETED";
  status: WeeklyReportStatus;
  submittedAt: string | null;
  done: WeeklyReportItem[];
  plan: WeeklyReportItem[];
  issue: string | null;
  // 지난주 계획 수와 그중 이번 주에 100%로 마친 수
  previousPlanCount: number;
  previousPlanDone: number;
}

export interface TeamWeeklyReport {
  weekStart: string;
  members: MemberWeeklyReport[];
}

export interface WeeklyReportRequest {
  done: WeeklyReportItem[];
  plan: WeeklyReportItem[];
  issue: string | null;
  submit: boolean;
}

// week: 그 주 월요일 (YYYY-MM-DD)
export function getTeamWeeklyReport(week: string): Promise<TeamWeeklyReport> {
  return apiFetch<TeamWeeklyReport>(`/api/weekly-reports?week=${week}`);
}

export function getMyWeeklyReport(week: string): Promise<MyWeeklyReport> {
  return apiFetch<MyWeeklyReport>(`/api/weekly-reports/me?week=${week}`);
}

export function saveMyWeeklyReport(week: string, body: WeeklyReportRequest): Promise<MyWeeklyReport> {
  return apiFetch<MyWeeklyReport>(`/api/weekly-reports/me?week=${week}`, { method: "PUT", body: JSON.stringify(body) });
}

// 나의 업무: 내가 쓴 주간 업무 한 주
export interface MyWeeklyReportEntry {
  weekStart: string;
  status: WeeklyReportStatus;
  submittedAt: string | null;
  updatedAt: string;
  done: WeeklyReportItem[];
  plan: WeeklyReportItem[];
  issue: string | null;
}

// 한 해(year)의 보고(최근 주부터), years는 보고가 있는 해 전체(최근부터, 연도 선택용)
export interface MyWeeklyReportHistory {
  year: number;
  years: number[];
  reports: MyWeeklyReportEntry[];
}

// year가 없으면 보고가 있는 가장 최근 해
export function getMyWeeklyReportHistory(year?: number | null): Promise<MyWeeklyReportHistory> {
  return apiFetch<MyWeeklyReportHistory>(`/api/weekly-reports/me/history${year ? `?year=${year}` : ""}`);
}
