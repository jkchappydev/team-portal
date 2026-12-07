-- 부서원 목록의 자리 배치도 이미지 (부서에 하나, 자리가 바뀌면 관리자가 새 이미지로 교체)
CREATE TABLE seat_chart (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  stored_name VARCHAR(36) NOT NULL,
  content_type VARCHAR(50) NOT NULL,
  updated_by BIGINT REFERENCES member (id),
  updated_at TIMESTAMPTZ NOT NULL
);
