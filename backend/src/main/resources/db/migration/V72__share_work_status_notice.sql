-- 근무 상황 변경 알림을 받는 사람마다 한 행씩 남기던 것을 변경 한 건당 한 행으로 바꿈
-- (팀원 1만 명이면 변경 한 건에 1만 행이 쌓였음)
-- 확인 상태는 사람별 "모두 확인한 시각"과 하나씩 확인한 알림만 따로 남김

-- 같은 변경으로 만들어진 행 묶음과 남길 행 (한 번에 저장해 만든 시각까지 같음)
CREATE TEMP TABLE notice_group ON COMMIT DROP AS
SELECT id, recipient_id, actor_id, created_at, read_at,
  min(id) OVER (PARTITION BY actor_id, action, label, start_date, end_date, created_at) AS keep_id
FROM work_status_notice;

CREATE TABLE work_status_notice_read (
  member_id BIGINT NOT NULL REFERENCES member (id) ON DELETE CASCADE,
  notice_id BIGINT NOT NULL REFERENCES work_status_notice (id) ON DELETE CASCADE,
  PRIMARY KEY (member_id, notice_id)
);

CREATE TABLE work_status_notice_read_until (
  member_id  BIGINT PRIMARY KEY REFERENCES member (id) ON DELETE CASCADE,
  -- 이 시각까지 만들어진 알림은 모두 확인한 것으로 봄
  read_until TIMESTAMPTZ NOT NULL
);

-- 화면에 나올 수 있는 최근 14일 알림 중 이미 확인했거나 원래 받지 않은 것은 확인한 것으로 옮겨 다시 뜨지 않게 함
INSERT INTO work_status_notice_read (member_id, notice_id)
SELECT m.id, n.id
FROM member m
CROSS JOIN work_status_notice n
WHERE n.id IN (SELECT keep_id FROM notice_group)
  AND n.created_at > now() - interval '14 days'
  AND n.actor_id <> m.id
  AND NOT EXISTS (SELECT 1 FROM notice_group g WHERE g.keep_id = n.id AND g.recipient_id = m.id AND g.read_at IS NULL);

DELETE FROM work_status_notice n USING notice_group g WHERE g.id = n.id AND g.id <> g.keep_id;

DROP INDEX idx_work_status_notice_unread;
ALTER TABLE work_status_notice DROP COLUMN recipient_id, DROP COLUMN read_at;
CREATE INDEX idx_work_status_notice_created ON work_status_notice (created_at DESC, id DESC);
