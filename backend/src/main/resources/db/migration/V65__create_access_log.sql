-- 접근 기록 (로그인·로그아웃·링크 계정 정보 조회 등 보안 관련 사건, 배포해도 남도록 DB에 보관)
CREATE TABLE access_log (
  id BIGSERIAL PRIMARY KEY,
  event VARCHAR(40) NOT NULL,
  member_id BIGINT,
  email VARCHAR(255),
  target VARCHAR(200),
  detail VARCHAR(200),
  ip VARCHAR(64),
  forwarded_for VARCHAR(200),
  user_agent VARCHAR(300),
  created_at TIMESTAMPTZ NOT NULL
);

-- 기간별 조회·보관 기간 정리, 사람별 조회용
CREATE INDEX access_log_created_at ON access_log (created_at DESC);
CREATE INDEX access_log_member_created_at ON access_log (member_id, created_at DESC);
