import { listHolidays } from "../api/holidays";
import { listWorkStatuses } from "../api/workStatuses";

// 받은 달 데이터를 새로 받지 않고 쓰는 시간
// 근무 상황은 등록·수정·삭제와 다른 팀원의 변경 알림(useLiveRefresh)이 캐시를 무효화하므로 이 시간과 관계없이 바로 갱신됨
const MONTH_STALE_TIME = 60_000;

// 한 달 근무 상황 조회 (근무 상황표·등록 창·미리 받기가 같은 캐시를 씀)
export function workStatusMonthQuery(year: number, month: number) {
  return {
    queryKey: ["workStatuses", year, month],
    queryFn: () => listWorkStatuses(year, month),
    staleTime: MONTH_STALE_TIME,
  };
}

// 한 달 공휴일 조회
export function holidayMonthQuery(year: number, month: number) {
  return {
    queryKey: ["holidays", year, month],
    queryFn: () => listHolidays(year, month),
    staleTime: MONTH_STALE_TIME,
  };
}
