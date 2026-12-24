package dev.jkchappy.portal.workstatus;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

// 근무 상황 변경 알림 (변경 한 건당 한 행을 모든 팀원이 함께 봄, 확인 상태는 WorkStatusNoticeRepository의 별도 테이블)
@Entity
@Table(name = "work_status_notice")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WorkStatusNotice {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "actor_id", nullable = false)
  private Long actorId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 10)
  private WorkStatusAction action;

  @Column(nullable = false, length = 300)
  private String label;

  @Column(name = "start_date", nullable = false)
  private LocalDate startDate;

  @Column(name = "end_date", nullable = false)
  private LocalDate endDate;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  public static WorkStatusNotice of(WorkStatusChangedEvent event, Instant createdAt) {
    WorkStatusNotice notice = new WorkStatusNotice();
    notice.actorId = event.actorId();
    notice.action = event.action();
    notice.label = event.label();
    notice.startDate = event.startDate();
    notice.endDate = event.endDate();
    notice.createdAt = createdAt;
    return notice;
  }
}
