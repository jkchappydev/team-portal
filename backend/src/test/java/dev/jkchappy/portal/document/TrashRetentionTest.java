package dev.jkchappy.portal.document;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class TrashRetentionTest {

  // 2027-02-01 15:00(KST) 삭제 → 30일 뒤 15:00 만료 → 다음 날 새벽 4시 삭제
  @Test
  void purgeAt_isFirstRunAfterThirtyDays() {
    assertThat(TrashRetention.purgeAt(Instant.parse("2027-02-01T06:00:00Z"))).isEqualTo("2027-03-03T19:00:00Z");
    // 새벽 1시 삭제는 30일 뒤 같은 날 새벽 4시
    assertThat(TrashRetention.purgeAt(Instant.parse("2027-01-31T16:00:00Z"))).isEqualTo("2027-03-02T19:00:00Z");
  }

  // 도입 전에 삭제한 항목은 도입일(2026-12-24)부터 30일
  @Test
  void purgeAt_beforeStart_countsFromStart() {
    assertThat(TrashRetention.purgeAt(Instant.parse("2026-08-01T00:00:00Z"))).isEqualTo("2027-01-22T19:00:00Z");
  }

  @Test
  void expiredBefore_isNullDuringGracePeriod() {
    assertThat(TrashRetention.expiredBefore(Instant.parse("2027-01-21T19:00:00Z"))).isNull();
    assertThat(TrashRetention.expiredBefore(Instant.parse("2027-01-22T19:00:00Z"))).isEqualTo("2026-12-23T19:00:00Z");
  }

  // 화면에 보이는 삭제 시각의 작업에서 실제로 만료 대상이 되고, 하루 전 작업에서는 대상이 아님
  @Test
  void purgeAt_matchesExpiry() {
    Instant deletedAt = Instant.parse("2027-02-01T06:00:00Z");
    Instant run = TrashRetention.purgeAt(deletedAt);
    assertThat(TrashRetention.expiredBefore(run)).isAfterOrEqualTo(deletedAt);
    assertThat(TrashRetention.expiredBefore(run.minusSeconds(86_400))).isBefore(deletedAt);
  }
}
