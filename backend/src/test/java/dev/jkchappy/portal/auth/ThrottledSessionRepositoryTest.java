package dev.jkchappy.portal.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.auth.ThrottledSessionRepository.ThrottledSession;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.session.MapSession;
import org.springframework.session.MapSessionRepository;

class ThrottledSessionRepositoryTest {

  private final MapSessionRepository store = new MapSessionRepository(new ConcurrentHashMap<>());
  private final ThrottledSessionRepository repository = new ThrottledSessionRepository(store, Duration.ofMinutes(5));
  private final Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
  private String id;

  @BeforeEach
  void setUp() {
    MapSession session = new MapSession();
    session.setLastAccessedTime(now);
    store.save(session);
    id = session.getId();
  }

  private Instant storedAccess() {
    return store.findById(id).getLastAccessedTime();
  }

  @Test
  void access_withinInterval_isNotStored() {
    ThrottledSession session = repository.findById(id);
    session.setLastAccessedTime(now.plusSeconds(299));
    repository.save(session);

    assertThat(session.getLastAccessedTime()).isEqualTo(now.plusSeconds(299));
    assertThat(storedAccess()).isEqualTo(now);
  }

  @Test
  void access_afterInterval_isStored() {
    ThrottledSession session = repository.findById(id);
    session.setLastAccessedTime(now.plusSeconds(300));
    repository.save(session);

    assertThat(storedAccess()).isEqualTo(now.plusSeconds(300));
  }

  // 연장처럼 세션 내용이 바뀌면 간격과 상관없이 사용 시각까지 바로 저장
  @Test
  void attributeChange_storesAccessImmediately() {
    ThrottledSession session = repository.findById(id);
    session.setLastAccessedTime(now.plusSeconds(10));
    session.setAttribute("key", "value");
    repository.save(session);

    assertThat(storedAccess()).isEqualTo(now.plusSeconds(10));
    assertThat(store.findById(id).<String>getAttribute("key")).isEqualTo("value");
  }

  @Test
  void findById_missingOrDeleted_returnsNull() {
    repository.deleteById(id);

    assertThat(repository.findById(id)).isNull();
  }
}
