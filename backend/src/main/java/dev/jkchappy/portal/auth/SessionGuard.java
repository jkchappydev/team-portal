package dev.jkchappy.portal.auth;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.audit.AccessEvent;
import dev.jkchappy.portal.audit.AccessLogService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

// 로그인 쿠키를 빼앗겨도 오래 못 쓰도록 세션을 점검
// - 로그인(또는 마지막 연장) 후 유지 시간이 지나면 쓰고 있어도 다시 로그인
// - 계속 연장해도 로그인 후 최대 유지 기간이 지나면 다시 로그인
// - 로그인한 브라우저 종류·운영체제가 바뀌면(다른 기기에서 쿠키를 쓴 것으로 보고) 세션을 끊고 기록
public class SessionGuard {

  static final String LOGIN_AT = "portal.loginAt";
  static final String EXTENDED_AT = "portal.extendedAt";
  static final String BROWSER = "portal.browser";

  // 남은 시간(밀리초)과 지금 연장하면 더 늘어나는지
  public record SessionStatus(long remainingMs, boolean extendable) {
  }

  private final Duration duration;
  private final Duration maxAge;
  private final Clock clock;
  private final AccountService accounts;
  private final AccessLogService accessLogs;

  public SessionGuard(Duration duration, Duration maxAge, Clock clock, AccountService accounts,
    AccessLogService accessLogs) {
    this.duration = duration;
    this.maxAge = maxAge;
    this.clock = clock;
    this.accounts = accounts;
    this.accessLogs = accessLogs;
  }

  // 로그인 성공 직후 로그인 시각과 브라우저를 세션에 남김
  public void markLogin(HttpServletRequest request) {
    HttpSession session = request.getSession();
    session.setAttribute(LOGIN_AT, clock.instant().toEpochMilli());
    session.setAttribute(BROWSER, browserOf(request));
    session.setAttribute(EXTENDED_AT, clock.millis());
  }

  // 지금부터 유지 시간을 다시 셈
  public SessionStatus extend(HttpSession session) {
    session.setAttribute(EXTENDED_AT, clock.millis());
    return status(session);
  }

  public SessionStatus status(HttpSession session) {
    // 이 점검이 생기기 전에 로그인한 세션은 지금부터 셈
    if (session.getAttribute(EXTENDED_AT) == null) session.setAttribute(EXTENDED_AT, clock.millis());
    Instant expiresAt = expiresAt(session);
    return new SessionStatus(Math.max(0, Duration.between(clock.instant(), expiresAt).toMillis()),
      expiresAt.isBefore(maxExpiresAt(session)));
  }

  // 유지 시간과 최대 유지 기간 중 먼저 끝나는 시각
  private Instant expiresAt(HttpSession session) {
    Instant max = maxExpiresAt(session);
    Long extendedAt = (Long) session.getAttribute(EXTENDED_AT);
    if (extendedAt == null) return max;
    Instant expiresAt = Instant.ofEpochMilli(extendedAt).plus(duration);
    return expiresAt.isBefore(max) ? expiresAt : max;
  }

  private Instant maxExpiresAt(HttpSession session) {
    return Instant.ofEpochMilli((Long) session.getAttribute(LOGIN_AT)).plus(maxAge);
  }

  // 계속 써도 되는 세션이면 true, 아니면 세션을 끊고 false
  public boolean check(HttpServletRequest request, OidcUser user) {
    HttpSession session = request.getSession(false);
    if (session == null) return true;
    // 이 점검이 생기기 전에 로그인한 세션은 지금부터 셈
    if (session.getAttribute(LOGIN_AT) == null) {
      markLogin(request);
      return true;
    }
    if (clock.instant().isAfter(expiresAt(session))) {
      session.invalidate();
      return false;
    }
    String browser = browserOf(request);
    if (!browser.equals(session.getAttribute(BROWSER))) {
      accessLogs.record(AccessEvent.SESSION_REJECTED, accounts.findMemberId(user.getSubject()), user.getEmail(), null,
        "브라우저 정보 불일치");
      session.invalidate();
      return false;
    }
    return true;
  }

  // 브라우저 정보에서 버전 숫자를 뺀 값 (브라우저 자동 업데이트로는 바뀌지 않게)
  static String browserOf(HttpServletRequest request) {
    String userAgent = request.getHeader("User-Agent");
    return userAgent == null ? "" : userAgent.replaceAll("[0-9._]+", "");
  }
}
