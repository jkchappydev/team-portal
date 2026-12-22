-- 등록·수정·삭제 이력 (누가, 언제, 어떤 데이터를 바꿨는지)
-- 1) 업무 테이블에 등록자·등록 시각·수정자·수정 시각·삭제자 칸을 채움
-- 2) 모든 등록·수정·삭제(연쇄 삭제, 직접 실행한 SQL 포함)를 change_log에 한 행씩 남김
-- 이 마이그레이션 이전의 기록은 알 수 없으므로 채우지 않고 NULL로 둠 (NULL = 확인할 수 없음)

CREATE TABLE change_log (
  id         BIGSERIAL PRIMARY KEY,
  table_name VARCHAR(63) NOT NULL,
  -- 바뀐 행의 기본 키 (여러 칸이면 쉼표로 이음)
  row_id     VARCHAR(200) NOT NULL,
  -- INSERT·UPDATE·DELETE
  action     VARCHAR(10) NOT NULL,
  -- USER: 로그인한 팀원, SYSTEM: 로그인 처리·주기 작업·협업 서버, DB: 앱을 거치지 않고 직접 실행한 SQL
  actor_type VARCHAR(10) NOT NULL,
  -- 팀원이 지워져도 기록은 남도록 참조 없이 값만 보관
  actor_id   BIGINT,
  -- 등록은 new_values, 삭제는 old_values에 행 전체, 수정은 바뀐 칸만 양쪽에 남김
  old_values JSONB,
  new_values JSONB,
  -- 한 번에 처리된 변경을 묶어 보기 위한 트랜잭션 번호
  tx_id      BIGINT NOT NULL DEFAULT txid_current(),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX idx_change_log_row ON change_log (table_name, row_id, id);
CREATE INDEX idx_change_log_actor ON change_log (actor_id, changed_at);
CREATE INDEX idx_change_log_changed_at ON change_log (changed_at);

-- 지금 트랜잭션의 로그인 사용자 (앱이 트랜잭션을 시작할 때 app.actor_subject에 구글 계정 식별자를 넣음)
CREATE FUNCTION audit_actor_id() RETURNS BIGINT LANGUAGE sql STABLE AS $$
  SELECT member_id FROM account WHERE google_subject = nullif(current_setting('app.actor_subject', true), '')
$$;

-- 등록·수정 시각과 작업자 보완 (JPA로 저장하는 값은 BaseEntity의 Auditing이 이미 채워 오므로 빈 값만 채움)
-- 인자 1: 수정 시각을 채울 쪽 (db: 앱이 넘기지 않으면 여기서 채움, app: 앱이 정한 값 그대로)
-- 인자 2: 수정으로 보지 않을 칸 (순서·위치처럼 다른 항목을 옮길 때 함께 바뀌는 값, 쉼표로 구분)
CREATE FUNCTION audit_stamp() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  tracked CONSTANT TEXT[] := ARRAY['created_at', 'created_by', 'updated_at', 'updated_by', 'deleted_at', 'deleted_by'];
  placement CONSTANT TEXT[] := string_to_array(TG_ARGV[1], ',');
  before_row JSONB;
  after_row JSONB := to_jsonb(NEW);
  actor BIGINT := audit_actor_id();
  stamp JSONB := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF after_row -> 'created_at' = 'null' THEN stamp := stamp || jsonb_build_object('created_at', now()); END IF;
    IF after_row -> 'created_by' = 'null' THEN stamp := stamp || jsonb_build_object('created_by', actor); END IF;
    -- 등록할 때 수정 시각·수정자도 등록 값으로 채움
    IF after_row -> 'updated_at' = 'null' THEN stamp := stamp || jsonb_build_object('updated_at', now()); END IF;
    IF after_row -> 'updated_by' = 'null' THEN stamp := stamp || jsonb_build_object('updated_by', actor); END IF;
  ELSE
    before_row := to_jsonb(OLD);
    IF (before_row - tracked) <> (after_row - tracked)
      AND (before_row - tracked - placement) = (after_row - tracked - placement) THEN
      -- 순서·위치만 바뀐 것은 수정으로 보지 않음 (change_log에는 남음)
      stamp := jsonb_build_object('updated_at', before_row -> 'updated_at', 'updated_by', before_row -> 'updated_by');
    ELSIF before_row -> 'deleted_at' IS DISTINCT FROM after_row -> 'deleted_at'
      AND (before_row - tracked) = (after_row - tracked) THEN
      -- 삭제 표시·복원은 삭제 시각·삭제자로 따로 남김
      stamp := jsonb_build_object('updated_at', before_row -> 'updated_at', 'updated_by', before_row -> 'updated_by');
    ELSE
      IF TG_ARGV[0] = 'db' AND before_row -> 'updated_at' = after_row -> 'updated_at' THEN
        stamp := jsonb_build_object('updated_at', now());
      END IF;
      -- 수정 시각이 바뀌었는데 앱이 수정자를 넘기지 않았으면 채움 (바꾼 사람을 모르면 앞 사람을 남겨 두지 않고 비움)
      IF (stamp ? 'updated_at' OR before_row -> 'updated_at' <> after_row -> 'updated_at')
        AND before_row -> 'updated_by' = after_row -> 'updated_by' THEN
        stamp := stamp || jsonb_build_object('updated_by', actor);
      END IF;
    END IF;
  END IF;
  NEW := jsonb_populate_record(NEW, stamp);
  RETURN NEW;
END $$;

-- 순서·위치만 바뀐 저장의 수정 시각·수정자를 되돌림 (본문이 커서 행 전체를 비교하지 않는 document, 수정자가 필수인 wbs_task용)
CREATE FUNCTION audit_keep_updated() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := OLD.updated_at;
  NEW.updated_by := OLD.updated_by;
  RETURN NEW;
END $$;

-- 삭제 표시(소프트 삭제)한 사람 채우기, 복원하면 비움
CREATE FUNCTION audit_stamp_deleted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.deleted_by := CASE WHEN NEW.deleted_at IS NULL THEN NULL ELSE audit_actor_id() END;
  RETURN NEW;
END $$;

-- 팀원은 삭제 날짜(deleted_on)만 있어 삭제 시각도 함께 채움
CREATE FUNCTION audit_stamp_member_deleted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.deleted_at := CASE WHEN NEW.deleted_on IS NULL THEN NULL ELSE now() END;
  NEW.deleted_by := CASE WHEN NEW.deleted_on IS NULL THEN NULL ELSE audit_actor_id() END;
  RETURN NEW;
END $$;

-- 변경 이력 한 행 남기기. 인자: 기본 키 칸 목록, 값을 남기지 않을 칸 목록(본문처럼 크거나 비밀인 값, 바뀐 사실만 남김)
CREATE FUNCTION audit_log() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  key_columns TEXT[] := string_to_array(TG_ARGV[0], ',');
  hidden TEXT[] := string_to_array(TG_ARGV[1], ',');
  hidden_nulls JSONB := '{}';
  hidden_changes JSONB := '{}';
  old_row JSONB;
  new_row JSONB;
  col TEXT;
  changed BOOLEAN;
  key_value TEXT;
BEGIN
  -- 큰 값을 JSON으로 바꾸지 않도록 먼저 비움
  FOREACH col IN ARRAY hidden LOOP
    hidden_nulls := hidden_nulls || jsonb_build_object(col, NULL);
    IF TG_OP = 'UPDATE' THEN
      EXECUTE format('SELECT ($1).%1$I IS DISTINCT FROM ($2).%1$I', col) INTO changed USING OLD, NEW;
      IF changed THEN hidden_changes := hidden_changes || jsonb_build_object(col, '(값 생략)'); END IF;
    END IF;
  END LOOP;
  IF TG_OP <> 'INSERT' THEN old_row := to_jsonb(jsonb_populate_record(OLD, hidden_nulls)) - hidden; END IF;
  IF TG_OP <> 'DELETE' THEN new_row := to_jsonb(jsonb_populate_record(NEW, hidden_nulls)) - hidden; END IF;

  SELECT string_agg(coalesce(new_row, old_row) ->> k.name, ',' ORDER BY k.pos) INTO key_value
  FROM unnest(key_columns) WITH ORDINALITY AS k(name, pos);

  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(o.key, o.value), jsonb_object_agg(o.key, new_row -> o.key) INTO old_row, new_row
    FROM jsonb_each(old_row) o WHERE o.value IS DISTINCT FROM new_row -> o.key;
    new_row := coalesce(new_row, '{}') || hidden_changes;
    -- 수정 시각·수정자만 바뀐 저장은 내용 변경이 아니므로 남기지 않음
    IF new_row - ARRAY['updated_at', 'updated_by'] = '{}' THEN RETURN NULL; END IF;
  END IF;

  INSERT INTO change_log (table_name, row_id, action, actor_type, actor_id, old_values, new_values)
  VALUES (TG_TABLE_NAME, key_value, TG_OP, coalesce(nullif(current_setting('app.actor_type', true), ''), 'DB'),
    audit_actor_id(), old_row, new_row);
  RETURN NULL;
END $$;

-- 빠져 있던 칸 추가 (기존 행은 NULL)
ALTER TABLE team ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE sub_team ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE department ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE laptop ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE notification_setting ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE laptop_loan ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE attachment ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE document_favorite ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE account ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT;
ALTER TABLE seat_chart ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_by BIGINT;
ALTER TABLE weekly_report ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT, ADD COLUMN updated_by BIGINT;
ALTER TABLE annual_leave_balance ADD COLUMN created_by BIGINT, ADD COLUMN updated_by BIGINT;
ALTER TABLE document_property ADD COLUMN created_by BIGINT, ADD COLUMN updated_by BIGINT;
ALTER TABLE external_contact ADD COLUMN updated_by BIGINT;
ALTER TABLE feedback ADD COLUMN updated_by BIGINT;
ALTER TABLE sidebar_link ADD COLUMN updated_by BIGINT;
ALTER TABLE work_status ADD COLUMN updated_by BIGINT;
ALTER TABLE space ADD COLUMN updated_by BIGINT, ADD COLUMN deleted_by BIGINT;
ALTER TABLE form_template ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT, ADD COLUMN deleted_by BIGINT;
ALTER TABLE document ADD COLUMN deleted_by BIGINT;
ALTER TABLE member ADD COLUMN created_by BIGINT, ADD COLUMN updated_at TIMESTAMPTZ, ADD COLUMN updated_by BIGINT,
  ADD COLUMN deleted_at TIMESTAMPTZ, ADD COLUMN deleted_by BIGINT;
-- 아래 셋은 수정 없이 지우고 다시 넣는 테이블이라 등록 칸만 둠
ALTER TABLE feedback_image ADD COLUMN created_by BIGINT;
ALTER TABLE wbs_task_assignee ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT;
ALTER TABLE weekly_report_item ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by BIGINT;

-- 칸을 채우는 트리거
DO $$
DECLARE
  item RECORD;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('team', 'db', 'sort_order'),
    ('sub_team', 'db', 'sort_order'),
    ('department', 'db', ''),
    ('laptop', 'db', 'sort_order'),
    ('laptop_loan', 'db', ''),
    ('notification_setting', 'db', ''),
    ('document_favorite', 'db', 'sort_order'),
    ('attachment', 'db', ''),
    ('account', 'db', ''),
    ('form_template', 'db', 'sort_order'),
    ('member', 'db', 'sort_order'),
    ('seat_chart', 'app', ''),
    ('weekly_report', 'app', ''),
    ('annual_leave_balance', 'app', ''),
    ('document_property', 'app', 'sort_order'),
    ('external_contact', 'app', 'sort_order'),
    ('feedback', 'app', ''),
    ('sidebar_link', 'app', 'sort_order'),
    ('work_status', 'app', ''),
    ('space', 'app', 'sort_order,section,home_document_id'),
    -- 수정 없이 지우고 다시 넣는 테이블 (등록 칸만 있음)
    ('feedback_image', 'app', ''),
    ('wbs_task_assignee', 'app', ''),
    ('weekly_report_item', 'app', '')
  ) AS t(table_name, updated_by_side, placement) LOOP
    EXECUTE format('CREATE TRIGGER audit_stamp BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION audit_stamp(%L, %L)',
      item.table_name, item.updated_by_side, item.placement);
  END LOOP;

  FOR item IN SELECT unnest(ARRAY['document', 'space', 'form_template']) AS table_name LOOP
    EXECUTE format('CREATE TRIGGER audit_stamp_deleted BEFORE UPDATE ON %I FOR EACH ROW '
      'WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at) EXECUTE FUNCTION audit_stamp_deleted()', item.table_name);
  END LOOP;

  -- 변경 이력을 남기는 트리거
  FOR item IN SELECT * FROM (VALUES
    ('account', 'id', 'google_subject'),
    ('annual_leave_balance', 'id', ''),
    ('attachment', 'id', ''),
    ('department', 'id', ''),
    ('document_favorite', 'member_id,document_id', ''),
    ('document_property', 'id', ''),
    ('external_contact', 'id', ''),
    ('feedback', 'id', ''),
    ('feedback_image', 'id', ''),
    ('form_template', 'id', ''),
    ('laptop', 'id', ''),
    ('laptop_loan', 'id', ''),
    ('member', 'id', ''),
    ('notification_setting', 'member_id,space_id', ''),
    ('seat_chart', 'id', ''),
    ('sidebar_link', 'id', 'account_info'),
    ('space', 'id', ''),
    ('sub_team', 'id', ''),
    ('team', 'id', ''),
    ('wbs_task', 'id', ''),
    ('wbs_task_assignee', 'task_id,member_id', ''),
    ('weekly_report', 'id', ''),
    ('weekly_report_item', 'id', ''),
    ('work_status', 'id', '')
  ) AS t(table_name, keys, hidden) LOOP
    EXECUTE format('CREATE TRIGGER audit_log AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_log(%L, %L)',
      item.table_name, item.keys, item.hidden);
  END LOOP;
END $$;

CREATE TRIGGER audit_stamp_deleted BEFORE UPDATE ON member FOR EACH ROW
  WHEN (OLD.deleted_on IS DISTINCT FROM NEW.deleted_on) EXECUTE FUNCTION audit_stamp_member_deleted();

CREATE TRIGGER audit_keep_updated BEFORE UPDATE ON document FOR EACH ROW
  WHEN ((OLD.space_id, OLD.parent_id, OLD.sort_order, OLD.attachment_id, OLD.properties_initialized, OLD.deleted_at)
      IS DISTINCT FROM
      (NEW.space_id, NEW.parent_id, NEW.sort_order, NEW.attachment_id, NEW.properties_initialized, NEW.deleted_at)
    AND (OLD.title, OLD.icon, OLD.cover, OLD.plain_text, OLD.content_state)
      IS NOT DISTINCT FROM (NEW.title, NEW.icon, NEW.cover, NEW.plain_text, NEW.content_state))
  EXECUTE FUNCTION audit_keep_updated();
CREATE TRIGGER audit_keep_updated BEFORE UPDATE ON wbs_task FOR EACH ROW
  WHEN ((OLD.parent_id, OLD.sort_order) IS DISTINCT FROM (NEW.parent_id, NEW.sort_order)
    AND (OLD.name, OLD.start_date, OLD.end_date, OLD.progress)
      IS NOT DISTINCT FROM (NEW.name, NEW.start_date, NEW.end_date, NEW.progress))
  EXECUTE FUNCTION audit_keep_updated();

-- 페이지 본문은 몇 초마다 저장되고 이미 document_snapshot·document_block_change가 이력을 남기므로 본문만 바뀐 저장은 제외
CREATE TRIGGER audit_log AFTER INSERT OR DELETE ON document FOR EACH ROW
  EXECUTE FUNCTION audit_log('id', 'content_state,plain_text');
CREATE TRIGGER audit_log_update AFTER UPDATE ON document FOR EACH ROW
  WHEN ((OLD.space_id, OLD.parent_id, OLD.title, OLD.icon, OLD.cover, OLD.kind, OLD.attachment_id, OLD.sort_order, OLD.deleted_at)
    IS DISTINCT FROM
    (NEW.space_id, NEW.parent_id, NEW.title, NEW.icon, NEW.cover, NEW.kind, NEW.attachment_id, NEW.sort_order, NEW.deleted_at))
  EXECUTE FUNCTION audit_log('id', 'content_state,plain_text');
-- 본문 이력은 만들 때 작성자·시각이 함께 저장되므로 지울 때만 남김
CREATE TRIGGER audit_log AFTER UPDATE OR DELETE ON document_snapshot FOR EACH ROW
  EXECUTE FUNCTION audit_log('id', 'content_state');
