package dev.jkchappy.portal.monitor;

import dev.jkchappy.portal.monitor.dto.ServiceStatusResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

// 모니터링 상세 화면의 애플리케이션·DB 동작 확인
// 접속자 수만큼 다른 서비스를 두드리지 않도록 30초마다 한꺼번에 확인해 두고 화면은 마지막 결과만 읽음
@Slf4j
@Service
public class ServiceCheckService {

  private final MonitorTargetService targetService;
  private final TargetProber prober;
  private final JdbcTemplate jdbcTemplate;
  private final Clock clock;
  // 마지막으로 읽은 대상 목록과, 대상 주소별 마지막 확인 결과
  private volatile List<MonitorTarget> targets = List.of();
  private final Map<String, ServiceStatusResponse.Check> results = new ConcurrentHashMap<>();
  private volatile OffsetDateTime checkedAt;
  private volatile ServiceStatusResponse.PortalDatabase portalDatabase;

  public ServiceCheckService(MonitorTargetService targetService, TargetProber prober,
    JdbcTemplate jdbcTemplate, Clock clock) {
    this.targetService = targetService;
    this.prober = prober;
    this.jdbcTemplate = jdbcTemplate;
    this.clock = clock;
  }

  public ServiceStatusResponse status() {
    return new ServiceStatusResponse(checkedAt, portalDatabase, pick(MonitorTarget.Group.APP), pick(MonitorTarget.Group.DB));
  }

  // 대상마다 최대 5초라 한 줄씩 기다리지 않도록 동시에 확인
  @Scheduled(initialDelay = 3_000, fixedDelay = 30_000)
  public void refresh() {
    reloadTargets();
    probe(targets);
    // 확인하는 사이 바뀐 목록까지 반영하고, 더 이상 쓰지 않는 주소의 결과는 지움
    reloadTargets();
    results.keySet().retainAll(targets.stream().map(MonitorTarget::target).toList());
    portalDatabase = checkPortalDatabase();
    checkedAt = OffsetDateTime.now(clock);
  }

  // 목록을 바꾼 직후: 새 주소만 바로 확인하고 나머지는 마지막 결과를 그대로 씀
  public ServiceStatusResponse applyTargetChange() {
    reloadTargets();
    probe(targets.stream().filter(target -> !results.containsKey(target.target())).toList());
    return status();
  }

  // DB를 읽지 못하면 마지막으로 읽은 목록으로 계속 확인 (DB 장애를 화면에 알릴 수 있도록)
  private void reloadTargets() {
    try {
      targets = targetService.findAll();
    } catch (RuntimeException e) {
      log.warn("모니터링 대상 조회 실패: {}", e.getMessage());
    }
  }

  private void probe(List<MonitorTarget> list) {
    try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
      List<Future<ServiceStatusResponse.Check>> futures = list.stream()
        .map(target -> executor.submit(() -> prober.probe(target)))
        .toList();
      futures.stream().map(ServiceCheckService::join).forEach(check -> results.put(check.target(), check));
    }
  }

  private List<ServiceStatusResponse.Check> pick(MonitorTarget.Group group) {
    // 결과는 대상 목록과 같은 순서 (확인 전인 대상은 제외)
    return targets.stream()
      .filter(target -> target.group() == group)
      .flatMap(target -> Optional.ofNullable(results.get(target.target())).stream()
        .map(check -> check.describedAs(target.id(), target.server(), target.name())))
      .toList();
  }

  private static ServiceStatusResponse.Check join(Future<ServiceStatusResponse.Check> future) {
    try {
      return future.get();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    } catch (java.util.concurrent.ExecutionException e) {
      throw new IllegalStateException(e.getCause());
    }
  }

  // 포털 DB(PostgreSQL)에 직접 쿼리: 버전, 응답 시간, 이 DB의 연결 수, 크기
  ServiceStatusResponse.PortalDatabase checkPortalDatabase() {
    long started = System.nanoTime();
    try {
      String version = jdbcTemplate.queryForObject("show server_version", String.class);
      long elapsed = Duration.ofNanos(System.nanoTime() - started).toMillis();
      Integer connections = jdbcTemplate.queryForObject(
        "select count(*) from pg_stat_activity where datname = current_database()", Integer.class);
      Long size = jdbcTemplate.queryForObject("select pg_database_size(current_database())", Long.class);
      // "17.6 (Debian 17.6-1.pgdg13+1)" 에서 버전 숫자만
      String shortVersion = version == null ? "" : version.split(" ")[0];
      return new ServiceStatusResponse.PortalDatabase(true, "PostgreSQL " + shortVersion, elapsed, connections, size, null);
    } catch (RuntimeException e) {
      log.warn("포털 DB 확인 실패: {}", e.getMessage());
      return new ServiceStatusResponse.PortalDatabase(false, null, null, null, null, "DB에 연결할 수 없습니다.");
    }
  }
}
