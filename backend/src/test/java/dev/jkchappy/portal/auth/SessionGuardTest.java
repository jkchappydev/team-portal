package dev.jkchappy.portal.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.audit.AccessEvent;
import dev.jkchappy.portal.audit.AccessLogService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

class SessionGuardTest {

  private static final Instant LOGIN = Instant.parse("2026-12-11T00:00:00Z");
  private static final String CHROME_131 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.6778.86 Safari/537.36";
  private static final String CHROME_132 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/132.0.6834.57 Safari/537.36";
  private static final String FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

  private final AccountService accounts = mock(AccountService.class);
  private final AccessLogService accessLogs = mock(AccessLogService.class);
  private final MutableClock clock = new MutableClock(LOGIN);
  private final SessionGuard guard = new SessionGuard(Duration.ofHours(4), Duration.ofDays(7), clock, accounts, accessLogs);
  private final MockHttpSession session = new MockHttpSession();

  private final OidcUser user = new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")),
    OidcIdToken.withTokenValue("token").subject("subject").issuedAt(LOGIN).expiresAt(LOGIN.plusSeconds(60))
      .claim("email", "member@example.com").build());

  private MockHttpServletRequest request(String userAgent) {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setSession(session);
    request.addHeader("User-Agent", userAgent);
    return request;
  }

  // 같은 브라우저는 버전이 올라가도 계속 사용
  @Test
  void check_sameBrowserAfterUpdate_allowed() {
    guard.markLogin(request(CHROME_131));
    clock.now = LOGIN.plus(Duration.ofHours(3));

    assertThat(guard.check(request(CHROME_132), user)).isTrue();
    assertThat(session.isInvalid()).isFalse();
  }

  // 최대 유지 기간이 지나면 계속 쓰고 있어도 세션을 끊음
  @Test
  void check_afterMaxAge_invalidates() {
    guard.markLogin(request(CHROME_131));
    clock.now = LOGIN.plus(Duration.ofDays(7)).plusSeconds(1);
    SessionGuard.markActivity(session, clock.now);

    assertThat(guard.check(request(CHROME_131), user)).isFalse();
    assertThat(session.isInvalid()).isTrue();
    verify(accessLogs, never()).record(any(), any(), any(), any(), any());
  }

  // 자동 조회가 계속 들어와도 조작이 없으면 세션을 끊음
  @Test
  void check_requestsWithoutActivity_invalidatesAfterIdleTimeout() {
    guard.markLogin(request(CHROME_131));
    clock.now = LOGIN.plus(Duration.ofHours(4));
    assertThat(guard.check(request(CHROME_131), user)).isTrue();

    clock.now = clock.now.plusSeconds(1);
    assertThat(guard.check(request(CHROME_131), user)).isFalse();
    assertThat(session.isInvalid()).isTrue();
  }

  // 조작하면 그때부터 다시 셈
  @Test
  void check_afterActivity_extendsIdleTimeout() {
    guard.markLogin(request(CHROME_131));
    clock.now = LOGIN.plus(Duration.ofHours(3));
    new SessionActivityController(clock).activity(session);
    clock.now = LOGIN.plus(Duration.ofHours(6));

    assertThat(guard.check(request(CHROME_131), user)).isTrue();
  }

  // 조작 시각이 없는 이전 세션은 바로 끊지 않음
  @Test
  void check_sessionWithoutActivityMark_allowed() {
    guard.markLogin(request(CHROME_131));
    session.removeAttribute(SessionGuard.LAST_ACTIVITY_AT);
    clock.now = LOGIN.plus(Duration.ofDays(1));

    assertThat(guard.check(request(CHROME_131), user)).isTrue();
  }

  // 다른 브라우저·운영체제에서 쓴 쿠키는 끊고 기록
  @Test
  void check_otherBrowser_invalidatesAndRecords() {
    when(accounts.findMemberId("subject")).thenReturn(12L);
    guard.markLogin(request(CHROME_131));

    assertThat(guard.check(request(FIREFOX_LINUX), user)).isFalse();
    assertThat(session.isInvalid()).isTrue();
    verify(accessLogs).record(eq(AccessEvent.SESSION_REJECTED), eq(12L), eq("member@example.com"), eq(null), eq("브라우저 정보 불일치"));
  }

  // 이 점검이 생기기 전 세션은 지금부터 셈
  @Test
  void check_sessionWithoutMark_startsCountingNow() {
    clock.now = LOGIN.plus(Duration.ofDays(30));

    assertThat(guard.check(request(CHROME_131), user)).isTrue();
    assertThat(session.getAttribute(SessionGuard.LOGIN_AT)).isEqualTo(clock.now.toEpochMilli());
  }

  private static final class MutableClock extends Clock {
    private Instant now;

    private MutableClock(Instant now) {
      this.now = now;
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }
}
