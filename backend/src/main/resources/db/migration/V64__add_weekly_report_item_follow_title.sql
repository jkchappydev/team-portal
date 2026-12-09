-- 주간업무 항목: 연결된 페이지 제목을 그대로 적은 항목은 페이지 제목이 바뀌면 조회 때 새 제목으로 보여 줌
-- (저장할 때 내용이 그 페이지의 현재 제목과 같으면 true, 직접 고쳐 적은 내용은 false로 그대로 둠)
ALTER TABLE weekly_report_item ADD COLUMN follow_title BOOLEAN NOT NULL DEFAULT FALSE;
