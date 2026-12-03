import type { WorkStatusDto } from "../api/workStatuses";

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// a가 끝난 다음 날부터 b 시작 전까지 주말만 끼어 있으면 이어진 것으로 봄 (금요일 연차 + 월요일 연차)
function continues(endDate: string, nextStart: string): boolean {
  let day = addDays(endDate, 1);
  while (day < nextStart) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) return false;
    day = addDays(day, 1);
  }
  return day === nextStart;
}

// 같은 팀원의 연차 중 target과 날짜가 끊김 없이 이어지는 연차 묶음 (target 포함, 날짜순)
export function leaveChain(target: WorkStatusDto, items: WorkStatusDto[]): WorkStatusDto[] {
  if (target.type !== "LEAVE") return [target];
  const leaves = [...new Map(items
    .filter((i) => i.type === "LEAVE" && i.memberId === target.memberId)
    .concat(target)
    .map((i) => [i.id, i])).values()]
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const index = leaves.findIndex((i) => i.id === target.id);
  let from = index;
  let to = index;
  while (from > 0 && continues(leaves[from - 1].endDate, leaves[from].startDate)) from--;
  while (to < leaves.length - 1 && continues(leaves[to].endDate, leaves[to + 1].startDate)) to++;
  return leaves.slice(from, to + 1);
}
