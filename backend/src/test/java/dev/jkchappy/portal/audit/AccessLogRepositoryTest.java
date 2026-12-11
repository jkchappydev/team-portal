package dev.jkchappy.portal.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class AccessLogRepositoryTest {

  @Autowired private AccessLogRepository repository;

  // 실제 테이블에 저장되고, 보관 기간이 지난 기록만 지움
  @Test
  void deleteOlderThan_removesOnlyOldRows() {
    Instant now = Instant.parse("2026-12-11T00:00:00Z");
    AccessLog old = repository.save(AccessLog.create(AccessEvent.LOGIN_SUCCESS, 1L, "old@example.com", null, null,
      "10.0.0.1", null, "Mozilla/5.0", now.minusSeconds(400L * 24 * 3600)));
    AccessLog recent = repository.save(AccessLog.create(AccessEvent.LINK_ACCOUNT_VIEW, 1L, null, "link:3", null,
      "10.0.0.1", "203.0.113.7, 10.0.0.1", "Mozilla/5.0", now));
    repository.flush();

    assertThat(repository.deleteOlderThan(now.minus(AccessLogService.RETENTION))).isEqualTo(1);
    assertThat(repository.findById(old.getId())).isEmpty();
    assertThat(repository.findById(recent.getId())).get()
      .extracting(AccessLog::getEvent, AccessLog::getTarget, AccessLog::getForwardedFor)
      .containsExactly(AccessEvent.LINK_ACCOUNT_VIEW, "link:3", "203.0.113.7, 10.0.0.1");
  }
}
