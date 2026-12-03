-- 주간보고 미제출 팀원에게 관리자가 보내는 작성 요청 알림 (같은 주에 한 사람에게 한 번만)
-- 팀원 수 × 주 수만큼만 쌓임
CREATE TABLE weekly_report_reminder (
  id           BIGSERIAL PRIMARY KEY,
  recipient_id BIGINT      NOT NULL REFERENCES member (id) ON DELETE CASCADE,
  sender_id    BIGINT      NOT NULL REFERENCES member (id) ON DELETE CASCADE,
  week_start   DATE        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL,
  read_at      TIMESTAMPTZ,
  UNIQUE (recipient_id, week_start)
);

-- 모아보기가 한 주의 알림 보낸 팀원을 읽음
CREATE INDEX idx_weekly_report_reminder_week ON weekly_report_reminder (week_start);
-- 알림 종이 받는 사람의 아직 확인하지 않은 알림을 읽음
CREATE INDEX idx_weekly_report_reminder_unread ON weekly_report_reminder (recipient_id, created_at) WHERE read_at IS NULL;
