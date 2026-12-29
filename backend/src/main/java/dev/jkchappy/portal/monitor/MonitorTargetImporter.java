package dev.jkchappy.portal.monitor;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

// 환경변수(MONITOR_TARGETS)로 관리하던 애플리케이션 목록을 DB로 한 번만 옮김 (이후 환경변수 값은 쓰지 않음)
@Slf4j
@Component
public class MonitorTargetImporter implements ApplicationRunner {

  private final String targets;
  private final MonitorTargetService targetService;

  public MonitorTargetImporter(@Value("${app.monitor.targets:}") String targets, MonitorTargetService targetService) {
    this.targets = targets;
    this.targetService = targetService;
  }

  @Override
  public void run(ApplicationArguments args) {
    int count = targetService.importOnce(MonitorTarget.parse(targets));
    if (count > 0) log.info("모니터링할 애플리케이션 {}건을 환경변수에서 DB로 옮겼습니다.", count);
  }
}
