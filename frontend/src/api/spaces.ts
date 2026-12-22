import { apiFetch } from "./client";

// 사이드바 최상위 항목 종류: 프로젝트는 메인 화면 갤러리에 보이고, 페이지는 보이지 않음
export type SpaceKind = "PROJECT" | "PAGE";
// 사이드바·메인 화면에서 나눠 보이는 구분: 내부 프로젝트 또는 외부 프로젝트 (종류와 별개라 페이지도 어느 쪽이든 둠)
export type SpaceSection = "INTERNAL" | "EXTERNAL";

export interface SpaceDto {
  id: number;
  name: string;
  description: string | null;
  documentCount: number;
  // 프로젝트 본문 페이지 문서 ID
  homeDocumentId: number | null;
  kind: SpaceKind;
  section: SpaceSection;
  // 본문 페이지의 이모지 아이콘 (null이면 없음)
  icon: string | null;
  // 본문 페이지 커버 (att:{첨부 ID} 또는 https 주소, null이면 없음)
  cover: string | null;
}

export function listSpaces(): Promise<SpaceDto[]> {
  return apiFetch<SpaceDto[]>("/api/spaces");
}

// 이름 없이 만들면 서버가 "제목 없음"으로 만들고, 화면에서 바로 이름을 입력
export function createSpace(name?: string, description?: string, kind?: SpaceKind, section?: SpaceSection): Promise<SpaceDto> {
  return apiFetch<SpaceDto>("/api/spaces", { method: "POST", body: JSON.stringify({ name, description, kind, section }) });
}

export function updateSpace(id: number, name: string, description?: string): Promise<SpaceDto> {
  return apiFetch<SpaceDto>(`/api/spaces/${id}`, { method: "PATCH", body: JSON.stringify({ name, description }) });
}

export function deleteSpace(id: number): Promise<void> {
  return apiFetch<void>(`/api/spaces/${id}`, { method: "DELETE" });
}

// 사이드바에서 끌어 옮긴 최상위 항목을 section 칸의 index 위치로 (0이 맨 위, 다른 칸에 놓으면 구분도 바뀜)
export function moveSpace(id: number, index: number, section: SpaceSection): Promise<void> {
  return apiFetch<void>(`/api/spaces/${id}/position`, { method: "PATCH", body: JSON.stringify({ index, section }) });
}

export function restoreSpace(id: number): Promise<void> {
  return apiFetch<void>(`/api/spaces/${id}/restore`, { method: "POST" });
}

// 사이드바 공유된 프로젝트 한 줄: 다른 팀이 이 팀 팀원을 담당자로 지정한 프로젝트(home: 본문 페이지)나 그 안의 페이지
export interface SharedItemDto {
  documentId: number;
  title: string | null;
  icon: string | null;
  documentKind: "PAGE" | "FILE" | "WBS";
  home: boolean;
  // 프로젝트를 만든 원래 팀
  team: string;
  space: SpaceDto;
}

export function listSharedSpaces(): Promise<SharedItemDto[]> {
  return apiFetch<SharedItemDto[]>("/api/spaces/shared");
}

// 프로젝트 하나 (다른 팀 프로젝트도: 공유받은 페이지의 상단 경로에서 원래 프로젝트를 열 때)
export function getSpace(id: number): Promise<SpaceDto> {
  return apiFetch<SpaceDto>(`/api/spaces/${id}`);
}
