-- 포털 버그 신고와 건의 게시판 (누구나 등록, 수정·삭제는 작성자만, 완료 표시는 관리자가 기록)
CREATE TABLE feedback (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  content TEXT NOT NULL,
  created_by BIGINT NOT NULL REFERENCES member (id),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  -- 완료 표시한 시각·관리자 (완료 전이면 null)
  done_at TIMESTAMPTZ,
  done_by BIGINT REFERENCES member (id)
);
-- 최신순 목록 (번호 역순)
CREATE INDEX feedback_created_at ON feedback (created_at DESC, id DESC);

-- 글에 첨부한 이미지 (파일은 저장소에 UUID 이름으로, 글을 지우면 함께 지움)
CREATE TABLE feedback_image (
  id BIGSERIAL PRIMARY KEY,
  feedback_id BIGINT NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
  stored_name VARCHAR(64) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  content_type VARCHAR(50) NOT NULL,
  size BIGINT NOT NULL,
  sort_order INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
-- 글별 이미지 순서대로
CREATE INDEX feedback_image_feedback ON feedback_image (feedback_id, sort_order);
