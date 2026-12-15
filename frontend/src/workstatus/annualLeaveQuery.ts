import { listAnnualLeaves } from "../api/annualLeaves";

export function annualLeaveQuery(year: number, team: string | null) {
  return {
    queryKey: ["annualLeaves", year, team],
    queryFn: () => listAnnualLeaves(year),
  };
}
