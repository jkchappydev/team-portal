import { getAnnualLeave, listAnnualLeaves } from "../api/annualLeaves";

export function annualLeaveQuery(year: number, team: string | null) {
  return {
    queryKey: ["annualLeaves", year, team],
    queryFn: () => listAnnualLeaves(year),
  };
}

// 대상자 한 명의 연차 조회 (연차는 사람 기준이라 고른 팀을 키에 넣지 않음)
export function memberAnnualLeaveQuery(year: number, memberId: number) {
  return {
    queryKey: ["annualLeaves", year, "member", memberId],
    queryFn: () => getAnnualLeave(memberId, year),
  };
}
