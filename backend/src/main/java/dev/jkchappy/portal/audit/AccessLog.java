package dev.jkchappy.portal.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

// 접근 기록 한 건 (팀원이 삭제돼도 기록은 남도록 member_id는 참조 없이 값만 보관)
@Entity
@Table(name = "access_log")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AccessLog {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 40, updatable = false)
  private AccessEvent event;

  @Column(name = "member_id", updatable = false)
  private Long memberId;

  @Column(length = 255, updatable = false)
  private String email;

  @Column(length = 200, updatable = false)
  private String target;

  @Column(length = 200, updatable = false)
  private String detail;

  @Column(length = 64, updatable = false)
  private String ip;

  @Column(name = "forwarded_for", length = 200, updatable = false)
  private String forwardedFor;

  @Column(name = "user_agent", length = 300, updatable = false)
  private String userAgent;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  public static AccessLog create(AccessEvent event, Long memberId, String email, String target, String detail,
    String ip, String forwardedFor, String userAgent, Instant createdAt) {
    AccessLog log = new AccessLog();
    log.event = event;
    log.memberId = memberId;
    log.email = cut(email, 255);
    log.target = cut(target, 200);
    log.detail = cut(detail, 200);
    log.ip = cut(ip, 64);
    log.forwardedFor = cut(forwardedFor, 200);
    log.userAgent = cut(userAgent, 300);
    log.createdAt = createdAt;
    return log;
  }

  // 칸 길이를 넘는 값은 잘라서 저장 (기록 실패 방지)
  private static String cut(String value, int max) {
    return value == null || value.length() <= max ? value : value.substring(0, max);
  }
}
