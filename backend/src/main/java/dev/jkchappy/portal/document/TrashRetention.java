package dev.jkchappy.portal.document;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

// 휴지통 보관 기간 규칙 (자동 영구 삭제와 화면의 남은 기간이 같은 계산을 씀)
public final class TrashRetention {

  public static final Duration PERIOD = Duration.ofDays(30);
  public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

  // 자동 삭제 도입일: 그 전에 삭제한 항목은 이 날부터 30일을 셈 (도입 직후 오래된 항목이 한꺼번에 지워지지 않게)
  static final Instant STARTED_AT = Instant.parse("2026-12-23T15:00:00Z");

  // 매일 자동 삭제 작업이 도는 시각 (TrashExpiryService의 cron과 같은 값)
  static final LocalTime RUN_AT = LocalTime.of(4, 0);

  private TrashRetention() {
  }

  // 실제로 영구 삭제되는 시각: 보관 기간이 끝난 뒤 처음 도는 자동 삭제 작업
  public static Instant purgeAt(Instant deletedAt) {
    ZonedDateTime expiresAt = (deletedAt.isBefore(STARTED_AT) ? STARTED_AT : deletedAt).plus(PERIOD).atZone(ZONE);
    ZonedDateTime run = expiresAt.with(RUN_AT);
    return (run.isBefore(expiresAt) ? run.plusDays(1) : run).toInstant();
  }

  // 이 시각까지 삭제한 항목이 만료 (도입 후 30일이 지나기 전에는 만료된 항목이 없어 null)
  static Instant expiredBefore(Instant now) {
    Instant cutoff = now.minus(PERIOD);
    return cutoff.isBefore(STARTED_AT) ? null : cutoff;
  }
}
