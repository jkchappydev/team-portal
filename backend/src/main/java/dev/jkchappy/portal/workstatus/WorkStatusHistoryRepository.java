package dev.jkchappy.portal.workstatus;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

// 근무 상황 변경 이력 조회 (DB 트리거가 남기는 change_log 사용, V69)
@Repository
@RequiredArgsConstructor
public class WorkStatusHistoryRepository {

  // 이력 한 행 (current: 지금 저장된 값, 삭제됐으면 null)
  public record LogRow(long id, String rowId, String action, Long actorId, Map<String, Object> oldValues,
    Map<String, Object> newValues, Instant changedAt, Map<String, Object> current) {}

  private static final TypeReference<Map<String, Object>> ROW = new TypeReference<>() {};

  private static final String LOGS = "select cl.id, cl.row_id, cl.action, cl.actor_id, cl.old_values::text as old_values, "
    + "cl.new_values::text as new_values, cl.changed_at, to_jsonb(w)::text as current_values "
    + "from change_log cl left join work_status w on w.id = cl.row_id::bigint where cl.table_name = 'work_status' ";

  private static final String NO_LOG =
    "not exists (select 1 from change_log cl where cl.table_name = 'work_status' and cl.row_id = w.id::text)";

  private final NamedParameterJdbcTemplate jdbc;
  private final JsonMapper json;

  // 근무 상황 한 건의 이력, 최근순
  public List<LogRow> findByWorkStatus(Long id, int limit) {
    return jdbc.query(LOGS + "and cl.row_id = :rowId order by cl.id desc limit :limit",
      Map.of("rowId", String.valueOf(id), "limit", limit), this::toLogRow);
  }

  // 대상자의 근무 상황(삭제된 것 포함) 이력, 최근순
  public List<LogRow> findByMember(Long memberId, int limit) {
    return jdbc.query(LOGS + "and cl.row_id in ("
        + "select ws.id::text from work_status ws where ws.member_id = :memberId "
        + "union all select d.row_id from change_log d where d.table_name = 'work_status' and d.action = 'DELETE' "
        + "and d.old_values ->> 'member_id' = :memberKey) order by cl.id desc limit :limit",
      Map.of("memberId", memberId, "memberKey", String.valueOf(memberId), "limit", limit), this::toLogRow);
  }

  // 이력 저장을 시작하기 전에 등록되어 이력이 한 건도 없는 근무 상황 한 건
  public List<Map<String, Object>> findUnlogged(Long id) {
    return jdbc.query("select to_jsonb(w)::text as row_values from work_status w where w.id = :id and " + NO_LOG,
      Map.of("id", id), (rs, i) -> parse(rs.getString("row_values")));
  }

  public List<Map<String, Object>> findUnloggedByMember(Long memberId, int limit) {
    return jdbc.query("select to_jsonb(w)::text as row_values from work_status w where w.member_id = :memberId and "
        + NO_LOG + " order by w.updated_at desc nulls last, w.id desc limit :limit",
      Map.of("memberId", memberId, "limit", limit), (rs, i) -> parse(rs.getString("row_values")));
  }

  private LogRow toLogRow(ResultSet rs, int index) throws SQLException {
    return new LogRow(rs.getLong("id"), rs.getString("row_id"), rs.getString("action"),
      rs.getObject("actor_id", Long.class), parse(rs.getString("old_values")), parse(rs.getString("new_values")),
      rs.getObject("changed_at", OffsetDateTime.class).toInstant(), parse(rs.getString("current_values")));
  }

  private Map<String, Object> parse(String value) {
    return value == null ? null : json.readValue(value, ROW);
  }
}
