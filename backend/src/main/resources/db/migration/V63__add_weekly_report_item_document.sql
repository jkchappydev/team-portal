-- 주간업무 항목: 작성 화면 오른쪽 목록(일정·수정한 페이지)에서 가져온 항목은 그 페이지를 기억해 조회 화면에서 바로 이동
-- 페이지가 완전히 지워지면 연결만 끊고 항목은 남김
ALTER TABLE weekly_report_item ADD COLUMN document_id BIGINT REFERENCES document (id) ON DELETE SET NULL;
