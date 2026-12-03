-- 주간보고 작성 요청 알림을 주마다 한 번에서 하루에 한 번으로 변경
-- sent_on: 보낸 날(서울 기준), 같은 팀원·같은 주·같은 날에는 한 건만
ALTER TABLE weekly_report_reminder ADD COLUMN sent_on DATE;
UPDATE weekly_report_reminder SET sent_on = (created_at AT TIME ZONE 'Asia/Seoul')::date;
ALTER TABLE weekly_report_reminder ALTER COLUMN sent_on SET NOT NULL;

ALTER TABLE weekly_report_reminder DROP CONSTRAINT weekly_report_reminder_recipient_id_week_start_key;
ALTER TABLE weekly_report_reminder
  ADD CONSTRAINT uq_weekly_report_reminder_daily UNIQUE (recipient_id, week_start, sent_on);
