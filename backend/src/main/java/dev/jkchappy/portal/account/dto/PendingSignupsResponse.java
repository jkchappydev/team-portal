package dev.jkchappy.portal.account.dto;

import dev.jkchappy.portal.account.Account;
import java.time.Instant;
import java.util.List;

// 승인 대기 중인 가입 요청 알림 (pending: 전체 건수, recent: 최근 요청자 일부)
public record PendingSignupsResponse(long pending, List<Requester> recent) {

  public record Requester(Long id, String name, String email, Instant requestedAt) {
    public static Requester from(Account account) {
      return new Requester(account.getId(), account.getGoogleName(), account.getEmail(), account.getRequestedAt());
    }
  }
}
