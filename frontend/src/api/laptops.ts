import { apiFetch } from "./client";
import type { JobRank } from "./members";

// 부서 공용 노트북 (memo: 가방·관리 번호 등)
export interface LaptopDto {
  id: number;
  name: string;
  memo: string | null;
}

// 대여 한 건 (시각은 ISO 문자열, returnedOn은 반납한 날 YYYY-MM-DD, 반납 전이면 null)
export interface LoanDto {
  id: number;
  laptopId: number;
  laptopName: string;
  startsAt: string;
  endsAt: string;
  purpose: string;
  organization: string | null;
  memberId: number | null;
  memberName: string | null;
  // 담당자 직책 (직책 라벨용)
  memberJobRank: JobRank | null;
  returnedOn: string | null;
  note: string | null;
  createdBy: number | null;
  createdAt: string;
}

export interface LoanRequest {
  laptopId: number;
  startsAt: string;
  endsAt: string;
  purpose: string;
  organization: string;
  memberId: number | null;
  note: string;
}

export const LAPTOPS_KEY = ["laptops"];
export const LOANS_KEY = ["laptops", "loans"];

const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const listLaptops = () => apiFetch<LaptopDto[]>("/api/laptops");
export const createLaptop = (name: string, memo: string) => apiFetch<LaptopDto[]>("/api/laptops", json("POST", { name, memo }));
export const updateLaptop = (id: number, name: string, memo: string) => apiFetch<LaptopDto[]>(`/api/laptops/${id}`, json("PUT", { name, memo }));
export const deleteLaptop = (id: number) => apiFetch<LaptopDto[]>(`/api/laptops/${id}`, json("DELETE"));
export const moveLaptop = (id: number, index: number) => apiFetch<LaptopDto[]>(`/api/laptops/${id}/position`, json("PATCH", { index }));

export const listLoans = (from: Date, to: Date) =>
  apiFetch<LoanDto[]>(`/api/laptops/loans?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`);
export const createLoan = (request: LoanRequest) => apiFetch<LoanDto>("/api/laptops/loans", json("POST", request));
export const updateLoan = (id: number, request: LoanRequest) => apiFetch<LoanDto>(`/api/laptops/loans/${id}`, json("PUT", request));
export const deleteLoan = (id: number) => apiFetch<void>(`/api/laptops/loans/${id}`, json("DELETE"));
export const toggleReturned = (id: number) => apiFetch<LoanDto>(`/api/laptops/loans/${id}/return`, json("POST"));
