-- 내 주간 업무의 "이번 주 수정한 페이지"(updated_by = 나, updated_at 범위, 최신순) 조회용
-- 인덱스가 없어 문서 전체를 훑었음 (문서 20만 건 기준 11.7ms → 0.1ms)
CREATE INDEX idx_document_updated_by ON document (updated_by, updated_at DESC) WHERE deleted_at IS NULL;
