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
// - 사용자가 화면을 조작하지 않은 시간이 길면 다시 로그인 (화면이 스스로 보내는 조회는 조작으로 치지 않음)
// - 로그인 후 최대 유지 기간이 지나면 계속 쓰고 있어도 다시 로그인
// - 로그인한 브라우저 종류·운영체제가 바뀌면(다른 기기에서 쿠키를 쓴 것으로 보고) 세션을 끊고 기록
public class SessionGuard {

  static final String LOGIN_AT = "portal.loginAt";
  static final String LAST_ACTIVITY_AT = "portal.lastActivityAt";
  static final String BROWSER = "portal.browser";

  private final Duration idleTimeout;
  private final Duration maxAge;
  private final Clock clock;
  private final AccountService accounts;
  private final AccessLogService accessLogs;

  public SessionGuard(Duration idleTimeout, Duration maxAge, Clock clock, AccountService accounts,
    AccessLogService accessLogs) {
    this.idleTimeout = idleTimeout;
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
    markActivity(session, clock.instant());
  }

  // 사용자가 화면을 조작한 시각을 세션에 남김
  static void markActivity(HttpSession session, Instant at) {
    session.setAttribute(LAST_ACTIVITY_AT, at.toEpochMilli());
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
    Instant loginAt = Instant.ofEpochMilli((Long) session.getAttribute(LOGIN_AT));
    if (clock.instant().isAfter(loginAt.plus(maxAge))) {
      session.invalidate();
      return false;
    }
    // 조작 시각이 없는 세션(이 점검이 생기기 전에 로그인)은 첫 조작 알림부터 셈
    Long lastActivityAt = (Long) session.getAttribute(LAST_ACTIVITY_AT);
    if (lastActivityAt != null && clock.instant().isAfter(Instant.ofEpochMilli(lastActivityAt).plus(idleTimeout))) {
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
