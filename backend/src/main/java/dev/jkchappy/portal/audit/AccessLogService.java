package dev.jkchappy.portal.audit;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

// 보안 관련 접근 기록 저장 (배포로 컨테이너 로그가 지워져도 남도록 DB에 1년 보관)
@Slf4j
@Service
public class AccessLogService {

  static final Duration RETENTION = Duration.ofDays(365);

  private final AccessLogRepository repository;
  private final Clock clock;
  private final TransactionTemplate newTransaction;

  public AccessLogService(AccessLogRepository repository, Clock clock, PlatformTransactionManager transactionManager) {
    this.repository = repository;
    this.clock = clock;
    this.newTransaction = new TransactionTemplate(transactionManager);
    this.newTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  // 지금 처리 중인 요청의 IP·브라우저 정보와 함께 기록 (기록 실패가 본 요청을 막지 않음)
  public void record(AccessEvent event, Long memberId, String email, String target, String detail) {
    HttpServletRequest request = currentRequest();
    String ip = request == null ? null : request.getRemoteAddr();
    String forwardedFor = request == null ? null : request.getHeader("X-Forwarded-For");
    String userAgent = request == null ? null : request.getHeader("User-Agent");
    log.info("접근 기록: event={}, memberId={}, email={}, target={}, detail={}, ip={}", event, memberId, email, target, detail, ip);
    try {
      // 호출한 쪽 트랜잭션과 분리해 기록 실패가 본 작업을 되돌리지 않게 함
      AccessLog entry = AccessLog.create(event, memberId, email, target, detail, ip, forwardedFor, userAgent, clock.instant());
      newTransaction.executeWithoutResult(status -> repository.save(entry));
    } catch (RuntimeException e) {
      log.warn("접근 기록 저장 실패: event={}, memberId={}", event, memberId, e);
    }
  }

  // 매일 새벽 3시 30분에 보관 기간이 지난 기록 삭제
  @Scheduled(cron = "0 30 3 * * *")
  @Transactional
  public void purge() {
    int deleted = repository.deleteOlderThan(clock.instant().minus(RETENTION));
    if (deleted > 0) log.info("보관 기간이 지난 접근 기록 {}건 삭제", deleted);
  }

  private static HttpServletRequest currentRequest() {
    return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
      ? attributes.getRequest() : null;
  }
}
