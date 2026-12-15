-- 기간 겹침 조회(start_date <= 말일 and end_date >= 1일)용 인덱스를 종료일 우선으로 교체
-- 시작일 우선 인덱스는 "시작일 <= 말일"이 지난 기록 전체에 해당해 기록이 쌓일수록 느려짐
-- 종료일 우선이면 조회 달 이후에 끝나는 기록만 읽어 기록 누적과 관계없이 일정 (18만 건 기준 16ms → 0.5ms)
CREATE INDEX idx_work_status_end_start ON work_status (end_date, start_date);
DROP INDEX IF EXISTS idx_work_status_period;
