package dev.jkchappy.portal.document;

import java.time.Clock;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

// 본문에서 블록을 지워 쓰이지 않게 된 일정 자동 영구 삭제
// (바로 지우면 되돌리기로 돌아온 블록이 비므로 휴지통과 같은 기간만큼 둔 뒤 삭제)
@Slf4j
@Service
@RequiredArgsConstructor
public class ScheduleCleanupService {

  // 하루 처리 상한 (남은 일정은 다음 날 처리)
  static final int BATCH_LIMIT = 500;

  private final ScheduleReferenceService references;
  private final TrashService trashService;
  private final Clock clock;

  // 매일 새벽 4시 10분 (휴지통 자동 삭제 다음)
  @Scheduled(cron = "0 10 4 * * *", zone = "Asia/Seoul")
  public void purgeUnused() {
    Instant now = clock.instant();
    if (!references.refreshUnused(now)) {
      log.warn("일정 블록을 확인하지 않은 본문이 남아 있어 쓰이지 않는 일정 정리를 미룸");
      return;
    }
    int purged = 0;
    for (Long id : references.findUnusedSince(now.minus(TrashRetention.PERIOD), BATCH_LIMIT)) {
      try {
        if (references.isUnused(id)) {
          trashService.purgeSchedule(id);
          purged++;
        }
      } catch (RuntimeException e) {
        log.warn("쓰이지 않는 일정 삭제 실패: id={}", id, e);
      }
    }
    if (purged > 0) {
      log.info("본문에서 지운 뒤 보관 기간이 지난 일정 {}건 영구 삭제", purged);
    }
  }
}
