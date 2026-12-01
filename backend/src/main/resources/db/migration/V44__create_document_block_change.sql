-- 본문 블록별 마지막 수정 시각·수정자 (협업 서버가 본문을 저장할 때 바뀐 블록만 기록)
-- 수정 알림을 눌러 들어온 팀원에게 마지막 확인 이후 다른 사람이 바꾼 블록을 표시하는 데 사용
-- 문서당 블록 수만큼만 쌓이고, 본문에서 지운 블록은 함께 지움
CREATE TABLE document_block_change (
  document_id BIGINT      NOT NULL REFERENCES document (id) ON DELETE CASCADE,
  block_id    VARCHAR(64) NOT NULL,
  changed_at  TIMESTAMPTZ NOT NULL,
  changed_by  BIGINT,
  PRIMARY KEY (document_id, block_id)
);
