import { useQuery } from "@tanstack/react-query";
import { getDepartment } from "../api/teams";

// 서버에서 부서 이름을 받기 전(로그인 전 화면 등)에 쓸 이름
export const DEFAULT_DEPARTMENT = process.env.NEXT_PUBLIC_PORTAL_NAME || "문화콘텐츠사업부";

export const DEPARTMENT_KEY = ["department"];

// 맨 위 부서 이름 (관리자가 부서원 관리에서 수정)
export function useDepartmentName(enabled = true): string {
  const { data } = useQuery({ queryKey: DEPARTMENT_KEY, queryFn: getDepartment, staleTime: 5 * 60_000, enabled });
  return data || DEFAULT_DEPARTMENT;
}
