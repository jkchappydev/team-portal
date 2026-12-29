package dev.jkchappy.portal.monitor;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.monitor.dto.MonitorTargetRequest;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 동작을 확인할 애플리케이션 목록 (개발자가 모니터링 화면에서 관리)
@Service
@RequiredArgsConstructor
public class MonitorTargetService {

  // 30초마다 모두 호출하므로 개수를 제한
  static final int MAX_TARGETS = 200;

  private final JdbcTemplate jdbcTemplate;

  @Transactional(readOnly = true)
  public List<MonitorTarget> findAll() {
    return jdbcTemplate.query("select id, server, target_group, name, target from monitor_target order by sort_order, id",
      (rs, i) -> new MonitorTarget(rs.getLong(1), rs.getString(2), MonitorTarget.Group.valueOf(rs.getString(3)),
        rs.getString(4), rs.getString(5)));
  }

  // 새 항목은 맨 아래
  @Transactional
  public void create(MonitorTargetRequest request) {
    String target = validTarget(request);
    lock();
    Integer count = jdbcTemplate.queryForObject("select count(*) from monitor_target", Integer.class);
    if (count != null && count >= MAX_TARGETS) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "애플리케이션은 최대 " + MAX_TARGETS + "개까지 등록할 수 있습니다.");
    }
    insert(new MonitorTarget(null, blankToNull(request.server()), MonitorTarget.Group.APP, request.name().trim(), target));
  }

  @Transactional
  public void update(Long id, MonitorTargetRequest request) {
    int updated = jdbcTemplate.update("update monitor_target set server = ?, name = ?, target = ? where id = ?",
      blankToNull(request.server()), request.name().trim(), validTarget(request), id);
    if (updated == 0) throw notFound();
  }

  @Transactional
  public void delete(Long id) {
    if (jdbcTemplate.update("delete from monitor_target where id = ?", id) == 0) throw notFound();
  }

  // targetId 항목의 바로 앞(after면 바로 뒤)으로 옮김
  @Transactional
  public void move(Long id, Long targetId, boolean after) {
    lock();
    List<Long> ids = new ArrayList<>(jdbcTemplate.queryForList("select id from monitor_target order by sort_order, id", Long.class));
    if (id.equals(targetId)) return;
    if (!ids.remove(id) || !ids.contains(targetId)) throw notFound();
    ids.add(ids.indexOf(targetId) + (after ? 1 : 0), id);
    for (int i = 0; i < ids.size(); i++) {
      jdbcTemplate.update("update monitor_target set sort_order = ? where id = ? and sort_order <> ?", i, ids.get(i), i);
    }
  }

  // 환경변수로 관리하던 목록을 처음 한 번만 옮김 (한 번이라도 등록된 적이 있으면 모두 지웠더라도 다시 넣지 않음)
  @Transactional
  public int importOnce(List<MonitorTarget> targets) {
    if (targets.isEmpty()) return 0;
    lock();
    Boolean used = jdbcTemplate.queryForObject("select is_called from monitor_target_id_seq", Boolean.class);
    if (Boolean.TRUE.equals(used)) return 0;
    targets.forEach(this::insert);
    return targets.size();
  }

  private void insert(MonitorTarget target) {
    jdbcTemplate.update("insert into monitor_target (server, target_group, name, target, sort_order) "
        + "values (?, ?, ?, ?, (select coalesce(max(sort_order), -1) + 1 from monitor_target))",
      target.server(), target.group().name(), target.name(), target.target());
  }

  private static String validTarget(MonitorTargetRequest request) {
    String target = request.target().trim();
    if (!MonitorTarget.isValidTarget(target)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "주소는 https://도메인 또는 호스트:포트 형식으로 입력해 주세요.");
    }
    return target;
  }

  private static BusinessException notFound() {
    return new BusinessException(ErrorCode.NOT_FOUND, "애플리케이션을 찾을 수 없습니다.");
  }

  // 목록을 바꾸는 요청끼리 순서가 꼬이지 않게
  private void lock() {
    jdbcTemplate.execute("lock table monitor_target in share row exclusive mode");
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
