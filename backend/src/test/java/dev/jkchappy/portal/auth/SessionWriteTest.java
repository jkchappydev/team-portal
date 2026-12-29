package dev.jkchappy.portal.auth;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.account.Account;
import dev.jkchappy.portal.account.AccountRepository;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.web.client.RestClient;

// 실제 요청에서 세션 사용 시각을 DB에 쓰는 시점 확인
@Import(TestcontainersConfig.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SessionWriteTest {

  @LocalServerPort
  private int port;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private AccountRepository accountRepository;

  @Autowired
  private JdbcIndexedSessionRepository sessions;

  @Autowired
  private JdbcTemplate jdbc;

  private String sessionId;
  private RestClient client;

  @BeforeEach
  @SuppressWarnings({"rawtypes", "unchecked"})
  void setUp() {
    Member member = memberRepository.save(Member.create("홍길동"));
    String subject = "session-write-" + member.getId();
    Account account = Account.createPending(subject, subject + "@example.com", "홍길동", Instant.now());
    account.approve(member, member.getId(), Instant.now());
    accountRepository.save(account);
    var idToken = OidcIdToken.withTokenValue("test-token").subject(subject)
      .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(600)).build();
    var user = new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), idToken);
    var context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(new OAuth2AuthenticationToken(user, user.getAuthorities(), "google"));
    Session session = sessions.createSession();
    session.setAttribute("SPRING_SECURITY_CONTEXT", context);
    ((SessionRepository) sessions).save(session);
    sessionId = session.getId();
    client = RestClient.builder().baseUrl("http://localhost:" + port)
      .defaultHeader(HttpHeaders.COOKIE, "SESSION="
        + Base64.getEncoder().encodeToString(sessionId.getBytes(StandardCharsets.UTF_8)) + "; XSRF-TOKEN=test-csrf")
      .defaultHeader("X-XSRF-TOKEN", "test-csrf")
      .defaultStatusHandler(HttpStatusCode::isError, (req, res) -> { })
      .build();
    // 첫 요청에서 로그인 시각이 세션에 저장됨
    assertThat(get()).isEqualTo(200);
  }

  private int get() {
    return client.get().uri("/api/auth/session").retrieve().toBodilessEntity().getStatusCode().value();
  }

  private int post(String uri) {
    return client.post().uri(uri).retrieve().toBodilessEntity().getStatusCode().value();
  }

  private long setLastAccess(Duration ago) {
    long time = Instant.now().minus(ago).toEpochMilli();
    jdbc.update("update spring_session set last_access_time = ? where session_id = ?", time, sessionId);
    return time;
  }

  private long lastAccess() {
    return jdbc.queryForObject("select last_access_time from spring_session where session_id = ?", Long.class, sessionId);
  }

  @Test
  void read_withinInterval_doesNotWriteSession() {
    long before = setLastAccess(Duration.ofMinutes(1));

    assertThat(get()).isEqualTo(200);

    assertThat(lastAccess()).isEqualTo(before);
  }

  @Test
  void read_afterInterval_writesSession() {
    long before = setLastAccess(Duration.ofMinutes(6));

    assertThat(get()).isEqualTo(200);

    assertThat(lastAccess()).isGreaterThan(before);
  }

  @Test
  void extend_writesSessionImmediately() {
    long before = setLastAccess(Duration.ofMinutes(1));

    assertThat(post("/api/auth/session/extend")).isEqualTo(200);

    assertThat(lastAccess()).isGreaterThan(before);
  }

  @Test
  void logout_deletesSessionImmediately() {
    assertThat(post("/api/auth/logout")).isEqualTo(204);

    assertThat(jdbc.queryForObject("select count(*) from spring_session where session_id = ?", Long.class, sessionId)).isZero();
    assertThat(get()).isEqualTo(401);
  }
}
