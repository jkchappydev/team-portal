-- 근무 상황 변경 이력에서 삭제된 항목을 대상자로 찾기 위한 인덱스 (지워진 행은 work_status에 없어 이력에서만 찾을 수 있음)
CREATE INDEX idx_change_log_work_status_deleted ON change_log ((old_values ->> 'member_id'))
  WHERE table_name = 'work_status' AND action = 'DELETE';
