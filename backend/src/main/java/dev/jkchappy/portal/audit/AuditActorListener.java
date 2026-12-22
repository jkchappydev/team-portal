package dev.jkchappy.portal.audit;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionExecution;
import org.springframework.transaction.TransactionExecutionListener;

// 쓰기 트랜잭션이 시작될 때 로그인 사용자를 DB에 알려 변경 이력(change_log)과 삭제자, JPA를 거치지 않는 저장의 작업자를 남기게 함
// 트랜잭션 안에서만 유효한 값이라 커넥션을 다시 쓰는 다음 요청으로 넘어가지 않음
@Component
@RequiredArgsConstructor
public class AuditActorListener implements TransactionExecutionListener {

  private final JdbcTemplate jdbcTemplate;

  @Override
  public void afterBegin(TransactionExecution transaction, Throwable beginFailure) {
    if (beginFailure != null || transaction.isReadOnly()) return;
    String subject = AuditActor.current();
    jdbcTemplate.queryForList("select set_config('app.actor_subject', ?, true), set_config('app.actor_type', ?, true)",
      subject == null ? "" : subject, subject == null ? "SYSTEM" : "USER");
  }
}
