package dev.jkchappy.portal.link;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class LinkAccountAccessLimiterTest {

  private static final Instant START = Instant.parse("2026-12-11T00:00:00Z");

  // 1분 안에 한도까지는 허용하고 그다음부터 막음
  @Test
  void acquire_overLimitWithinWindow_throwsTooManyRequests() {
    LinkAccountAccessLimiter limiter = new LinkAccountAccessLimiter(Clock.fixed(START, ZoneOffset.UTC));
    for (int i = 0; i < LinkAccountAccessLimiter.MAX_PER_WINDOW; i++) limiter.acquire(1L);

    assertThatThrownBy(() -> limiter.acquire(1L))
      .isInstanceOf(BusinessException.class)
      .extracting("errorCode").isEqualTo(ErrorCode.TOO_MANY_REQUESTS);
  }

  // 한도는 사람마다 따로 셈
  @Test
  void acquire_otherUser_notAffected() {
    LinkAccountAccessLimiter limiter = new LinkAccountAccessLimiter(Clock.fixed(START, ZoneOffset.UTC));
    for (int i = 0; i < LinkAccountAccessLimiter.MAX_PER_WINDOW; i++) limiter.acquire(1L);

    assertThatCode(() -> limiter.acquire(2L)).doesNotThrowAnyException();
  }

  // 1분이 지나면 다시 조회 가능
  @Test
  void acquire_afterWindow_allowedAgain() {
    MutableClock clock = new MutableClock(START);
    LinkAccountAccessLimiter limiter = new LinkAccountAccessLimiter(clock);
    for (int i = 0; i < LinkAccountAccessLimiter.MAX_PER_WINDOW; i++) limiter.acquire(1L);

    clock.now = START.plus(LinkAccountAccessLimiter.WINDOW).plus(Duration.ofSeconds(1));
    assertThatCode(() -> limiter.acquire(1L)).doesNotThrowAnyException();
  }

  private static final class MutableClock extends Clock {
    private Instant now;

    private MutableClock(Instant now) {
      this.now = now;
    }

    @Override
    public java.time.ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(java.time.ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }
}
