package dev.jkchappy.portal.audit;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.auditing.DateTimeProvider;
import org.springframework.data.domain.AuditorAware;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

// BaseEntity의 등록·수정 시각과 작업자를 채우는 JPA Auditing 설정
@Configuration(proxyBeanMethods = false)
@EnableJpaAuditing(auditorAwareRef = "auditorAware", dateTimeProviderRef = "auditingDateTimeProvider")
public class JpaAuditingConfig {

  private static final String CACHE_KEY = JpaAuditingConfig.class.getName() + ".memberId";

  @Bean
  DateTimeProvider auditingDateTimeProvider() {
    return () -> Optional.of(Instant.now());
  }

  // 로그인한 팀원 번호. 저장(flush) 중에 불리므로 JPA 대신 JDBC로 조회
  @Bean
  AuditorAware<Long> auditorAware(JdbcTemplate jdbcTemplate) {
    return () -> {
      String subject = AuditActor.current();
      if (subject == null) return Optional.empty();
      // 여러 건을 저장해도 요청마다 한 번만 조회
      RequestAttributes request = RequestContextHolder.getRequestAttributes();
      if (request != null && request.getAttribute(CACHE_KEY, RequestAttributes.SCOPE_REQUEST) instanceof Long cached) {
        return Optional.of(cached);
      }
      List<Long> ids = jdbcTemplate.queryForList(
        "select member_id from account where google_subject = ? and member_id is not null", Long.class, subject);
      if (ids.isEmpty()) return Optional.empty();
      if (request != null) request.setAttribute(CACHE_KEY, ids.get(0), RequestAttributes.SCOPE_REQUEST);
      return Optional.of(ids.get(0));
    };
  }
}
