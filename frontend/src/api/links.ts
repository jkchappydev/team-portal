import { apiFetch } from "./client";

// 사이드바 "링크"에 팀이 함께 걸어 두는 외부 주소
export interface LinkDto {
  id: number;
  title: string;
  url: string;
  // 이모지 아이콘 (없으면 null, 화면에서 기본 링크 선 아이콘)
  icon: string | null;
  // 계정 정보가 있는지 (내용은 목록에 싣지 않고 팝업·수정 창을 열 때 getLinkAccount로 조회)
  hasAccountInfo: boolean;
}

export const LINKS_KEY = ["links"];

export function listLinks(): Promise<LinkDto[]> {
  return apiFetch<LinkDto[]>("/api/links");
}

// 링크 하나의 계정 정보 (서버에는 암호화해 저장, 없으면 null)
export function getLinkAccount(id: number): Promise<string | null> {
  return apiFetch<{ accountInfo: string | null }>(`/api/links/${id}/account`).then((r) => r.accountInfo);
}

// 계정 정보 조회 키 (LINKS_KEY 아래라 링크를 바꾸면 함께 다시 읽음)
export const linkAccountKey = (id: number) => [...LINKS_KEY, id, "account"];

export function createLink(url: string, title: string, icon?: string | null, accountInfo?: string | null): Promise<LinkDto> {
  return apiFetch<LinkDto>("/api/links", {
    method: "POST",
    body: JSON.stringify({ url, title, icon: icon ?? null, accountInfo: accountInfo ?? null }),
  });
}

// 링크 수정 (제목·주소·아이콘·계정 정보를 한 번에)
export function updateLink(id: number, url: string, title: string, icon?: string | null, accountInfo?: string | null): Promise<LinkDto> {
  return apiFetch<LinkDto>(`/api/links/${id}`, {
    method: "PUT",
    body: JSON.stringify({ url, title, icon: icon ?? null, accountInfo: accountInfo ?? null }),
  });
}

// 끌어 옮긴 링크를 index 위치로 (0이 맨 위)
export function moveLink(id: number, index: number): Promise<void> {
  return apiFetch<void>(`/api/links/${id}/position`, { method: "PATCH", body: JSON.stringify({ index }) });
}

export function deleteLink(id: number): Promise<void> {
  return apiFetch<void>(`/api/links/${id}`, { method: "DELETE" });
}
