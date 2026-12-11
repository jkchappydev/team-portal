package dev.jkchappy.portal.link;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

// 링크 계정 정보 조회 횟수 제한 (탈취된 세션으로 계정 정보를 한꺼번에 빼 가는 것을 막음)
@Component
public class LinkAccountAccessLimiter {

  static final int MAX_PER_WINDOW = 30;
  static final Duration WINDOW = Duration.ofMinutes(1);

  private final Clock clock;
  private final Map<Long, Deque<Instant>> accessesByUser = new ConcurrentHashMap<>();

  public LinkAccountAccessLimiter(Clock clock) {
    this.clock = clock;
  }

  // 최근 1분 조회가 한도를 넘으면 429, 아니면 이번 조회를 기록
  public void acquire(Long userId) {
    Instant now = clock.instant();
    Instant windowStart = now.minus(WINDOW);
    boolean[] allowed = {true};
    accessesByUser.compute(userId, (id, accesses) -> {
      Deque<Instant> recent = accesses == null ? new ArrayDeque<>() : accesses;
      while (!recent.isEmpty() && !recent.peekFirst().isAfter(windowStart)) recent.pollFirst();
      if (recent.size() >= MAX_PER_WINDOW) allowed[0] = false;
      else recent.addLast(now);
      return recent;
    });
    if (!allowed[0]) throw new BusinessException(ErrorCode.TOO_MANY_REQUESTS);
  }
}
