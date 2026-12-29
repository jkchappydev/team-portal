-- 근무 상황 입력 창의 변경 이력 목록을 등록일·최종 수정일로 단순화하면서 쓰지 않게 된 인덱스(V73) 제거
DROP INDEX idx_change_log_work_status_deleted;
