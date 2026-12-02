-- 주간업무보고: 팀원별·주(월요일 시작)별 보고 한 건과 그 안의 항목(이번 주 한 일·다음 주 계획)
-- 팀원 수 × 주 수만큼만 쌓이고, 항목은 보고당 최대 30개씩
CREATE TABLE weekly_report (
  id           BIGSERIAL PRIMARY KEY,
  member_id    BIGINT        NOT NULL REFERENCES member (id) ON DELETE CASCADE,
  week_start   DATE          NOT NULL,
  status       VARCHAR(10)   NOT NULL,
  issue        VARCHAR(2000),
  submitted_at TIMESTAMPTZ,
  updated_at   TIMESTAMPTZ   NOT NULL,
  UNIQUE (member_id, week_start)
);

-- 모아보기·메인 화면이 한 주의 보고 전체를 읽음
CREATE INDEX idx_weekly_report_week ON weekly_report (week_start);

CREATE TABLE weekly_report_item (
  id         BIGSERIAL PRIMARY KEY,
  report_id  BIGINT       NOT NULL REFERENCES weekly_report (id) ON DELETE CASCADE,
  section    VARCHAR(10)  NOT NULL,
  space_id   BIGINT       REFERENCES space (id) ON DELETE SET NULL,
  content    VARCHAR(300) NOT NULL,
  progress   SMALLINT,
  sort_order INT          NOT NULL
);

CREATE INDEX idx_weekly_report_item_report ON weekly_report_item (report_id, section, sort_order);
