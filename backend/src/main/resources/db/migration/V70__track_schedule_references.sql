-- 본문(document_id)의 일정 블록이 가리키는 일정(WBS 문서), 본문을 저장할 때마다 협업 서버가 보낸 목록으로 맞춤
-- (복사해 붙여넣은 블록은 여러 본문이 같은 일정을 가리킬 수 있음)
CREATE TABLE document_schedule (
  document_id BIGINT NOT NULL REFERENCES document (id) ON DELETE CASCADE,
  schedule_id BIGINT NOT NULL REFERENCES document (id) ON DELETE CASCADE,
  PRIMARY KEY (document_id, schedule_id)
);
CREATE INDEX idx_document_schedule_schedule ON document_schedule (schedule_id);

-- 어느 본문에서도 쓰이지 않는 일정과 그 상태를 처음 확인한 시각 (보관 기간이 지나면 영구 삭제)
CREATE TABLE unused_schedule (
  schedule_id  BIGINT PRIMARY KEY REFERENCES document (id) ON DELETE CASCADE,
  unused_since TIMESTAMPTZ NOT NULL
);

-- 일정 블록을 아직 확인하지 않은 본문 (남아 있으면 쓰이는 일정을 잘못 지울 수 있어 정리를 미룸)
CREATE TABLE schedule_scan_pending (
  document_id BIGINT PRIMARY KEY REFERENCES document (id) ON DELETE CASCADE
);

INSERT INTO schedule_scan_pending (document_id)
SELECT id FROM document WHERE content_state IS NOT NULL;

-- 본문이 어떤 경로로 바뀌어도(저장·복제·이력 복원) 확인 대상으로 올림, 협업 서버 저장은 바로 이어서 확인 완료 처리
CREATE FUNCTION queue_schedule_scan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO schedule_scan_pending (document_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE TRIGGER queue_schedule_scan_insert AFTER INSERT ON document FOR EACH ROW
  WHEN (NEW.content_state IS NOT NULL) EXECUTE FUNCTION queue_schedule_scan();
CREATE TRIGGER queue_schedule_scan_update AFTER UPDATE OF content_state ON document FOR EACH ROW
  WHEN (NEW.content_state IS NOT NULL AND OLD.content_state IS DISTINCT FROM NEW.content_state)
  EXECUTE FUNCTION queue_schedule_scan();
