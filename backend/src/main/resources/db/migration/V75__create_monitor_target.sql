-- 모니터링 화면에서 동작을 확인할 애플리케이션 목록 (이전에는 환경변수 MONITOR_TARGETS로만 관리)
-- 기존 목록은 백엔드가 처음 뜰 때 환경변수에서 한 번 옮김 (MonitorTargetImporter)
CREATE TABLE monitor_target (
  id           BIGSERIAL PRIMARY KEY,
  -- 어느 운영 서버 것인지 (서버 이름 또는 IP), NULL이면 포털 서버
  server       VARCHAR(100),
  target_group VARCHAR(10) NOT NULL DEFAULT 'APP',
  name         VARCHAR(100) NOT NULL,
  -- http(s)://주소 또는 host:port
  target       VARCHAR(300) NOT NULL,
  sort_order   INT NOT NULL,
  created_at   TIMESTAMPTZ,
  created_by   BIGINT,
  updated_at   TIMESTAMPTZ,
  updated_by   BIGINT
);

CREATE TRIGGER audit_stamp BEFORE INSERT OR UPDATE ON monitor_target FOR EACH ROW
  EXECUTE FUNCTION audit_stamp('db', 'sort_order');
CREATE TRIGGER audit_log AFTER INSERT OR UPDATE OR DELETE ON monitor_target FOR EACH ROW
  EXECUTE FUNCTION audit_log('id', '');
