-- 주간보고 "이번 주 내 WBS 작업": 팀원별 배정 작업 조회 (기본 키는 작업 ID가 앞이라 팀원 기준 조회에 못 씀)
CREATE INDEX idx_wbs_task_assignee_member ON wbs_task_assignee (member_id);
