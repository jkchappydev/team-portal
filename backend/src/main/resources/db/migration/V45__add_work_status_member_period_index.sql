-- 팀원별 기간 조회 (같은 날짜 같은 종류 휴무 중복 검사)
CREATE INDEX idx_work_status_member_period ON work_status (member_id, start_date, end_date);
