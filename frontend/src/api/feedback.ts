import { apiFetch } from "./client";

// 버그·건의 글 하나 (doneAt: 관리자가 완료 표시한 시각, 완료 전이면 null)
export interface FeedbackDto {
  id: number;
  title: string;
  content: string;
  createdBy: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
  doneByName: string | null;
  // 첨부 이미지 (순서대로)
  images: FeedbackImageDto[];
}

export interface FeedbackImageDto {
  id: number;
  name: string;
}

// 목록 한 쪽 (total: 전체 글 수)
export interface FeedbackPageDto {
  items: FeedbackDto[];
  total: number;
}

// keepImageIds: 수정할 때 남길 기존 이미지, images: 새로 붙일 이미지
export interface FeedbackRequest {
  title: string;
  content: string;
  keepImageIds?: number[];
  images: File[];
}

// 서버의 한 쪽 글 수 (FeedbackService.PAGE_SIZE)
export const FEEDBACK_PAGE_SIZE = 20;
// 서버 한도 (FeedbackService.MAX_IMAGES, MAX_IMAGE_BYTES)
export const FEEDBACK_MAX_IMAGES = 10;
export const FEEDBACK_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const FEEDBACK_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const FEEDBACK_KEY = ["feedback"];

const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const listFeedback = (page: number) => apiFetch<FeedbackPageDto>(`/api/feedback?page=${page}`);
export const feedbackImageUrl = (imageId: number) => `/api/feedback/images/${imageId}`;

// 제목·내용·이미지를 multipart로
function form(request: FeedbackRequest): FormData {
  const data = new FormData();
  data.append("title", request.title);
  data.append("content", request.content);
  request.keepImageIds?.forEach((id) => data.append("keepImageIds", String(id)));
  request.images.forEach((file) => data.append("images", file, file.name));
  return data;
}

export const createFeedback = (request: FeedbackRequest) => apiFetch<FeedbackDto>("/api/feedback", { method: "POST", body: form(request) });
export const updateFeedback = (id: number, request: FeedbackRequest) =>
  apiFetch<FeedbackDto>(`/api/feedback/${id}`, { method: "PUT", body: form(request) });
export const deleteFeedback = (id: number) => apiFetch<void>(`/api/feedback/${id}`, json("DELETE"));
export const markFeedbackDone = (id: number, done: boolean) => apiFetch<FeedbackDto>(`/api/feedback/${id}/done`, json("PATCH", { done }));
