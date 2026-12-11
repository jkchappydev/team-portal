package dev.jkchappy.portal.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

class AccessLogServiceTest {

  private static final Instant NOW = Instant.parse("2026-12-11T01:00:00Z");

  private final AccessLogRepository repository = mock(AccessLogRepository.class);
  private final AccessLogService service = new AccessLogService(repository, Clock.fixed(NOW, ZoneOffset.UTC),
    mock(PlatformTransactionManager.class));

  @AfterEach
  void clearRequest() {
    RequestContextHolder.resetRequestAttributes();
  }

  // 처리 중인 요청의 IP·프록시 경로·브라우저 정보를 함께 저장
  @Test
  void record_savesRequestInfo() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setRemoteAddr("203.0.113.7");
    request.addHeader("X-Forwarded-For", "203.0.113.7, 172.18.0.1");
    request.addHeader("User-Agent", "Mozilla/5.0");
    RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

    service.record(AccessEvent.LINK_ACCOUNT_VIEW, 3L, null, "link:9", null);

    ArgumentCaptor<AccessLog> saved = ArgumentCaptor.forClass(AccessLog.class);
    verify(repository).save(saved.capture());
    assertThat(saved.getValue())
      .extracting(AccessLog::getEvent, AccessLog::getMemberId, AccessLog::getTarget, AccessLog::getIp,
        AccessLog::getForwardedFor, AccessLog::getUserAgent, AccessLog::getCreatedAt)
      .containsExactly(AccessEvent.LINK_ACCOUNT_VIEW, 3L, "link:9", "203.0.113.7", "203.0.113.7, 172.18.0.1",
        "Mozilla/5.0", NOW);
  }

  // 저장이 실패해도 본 요청은 그대로 진행
  @Test
  void record_saveFailure_doesNotThrow() {
    when(repository.save(any())).thenThrow(new IllegalStateException("DB 연결 끊김"));

    assertThatCode(() -> service.record(AccessEvent.LOGIN_SUCCESS, 1L, "a@example.com", null, null))
      .doesNotThrowAnyException();
  }

  // 너무 긴 브라우저 정보는 칸 길이에 맞춰 자름
  @Test
  void record_cutsLongValues() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.addHeader("User-Agent", "a".repeat(500));
    RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

    service.record(AccessEvent.LOGOUT, 1L, "a@example.com", null, null);

    ArgumentCaptor<AccessLog> saved = ArgumentCaptor.forClass(AccessLog.class);
    verify(repository).save(saved.capture());
    assertThat(saved.getValue().getUserAgent()).hasSize(300);
  }
}
