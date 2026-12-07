import { apiFetch } from "./client";

export interface SeatChartDto {
  exists: boolean;
  // 이미지가 바뀔 때마다 달라지는 값 (이미지 주소에 붙여 새 이미지를 받게 함)
  version: number | null;
  updatedAt: string | null;
  updatedByName: string | null;
}

export function getSeatChart(): Promise<SeatChartDto> {
  return apiFetch<SeatChartDto>("/api/seat-chart");
}

export function seatChartImageUrl(version: number): string {
  return `/api/seat-chart/image?v=${version}`;
}

export function uploadSeatChart(file: File): Promise<SeatChartDto> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<SeatChartDto>("/api/seat-chart", { method: "POST", body: form });
}

export function deleteSeatChart(): Promise<SeatChartDto> {
  return apiFetch<SeatChartDto>("/api/seat-chart", { method: "DELETE" });
}
