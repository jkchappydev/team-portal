package dev.jkchappy.portal.common;

import jakarta.persistence.Column;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Transient;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import org.springframework.data.annotation.CreatedBy;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedBy;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

// 등록·수정 시각과 작업자를 저장할 때 자동으로 채우는 공통 상위 클래스 (사용자가 관리하는 Entity는 모두 상속)
// V69 이전 행은 확인할 수 없는 값이 null, 로그인 사용자가 없는 작업(가입 신청 등)은 작업자가 null일 수 있음
// JdbcTemplate·벌크 쿼리는 DB 트리거(audit_stamp)가 채우고, 삭제를 포함한 변경 내역은 change_log에 남음
@MappedSuperclass
@EntityListeners(AuditingEntityListener.class)
@Getter
public abstract class BaseEntity {

  @CreatedDate
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;

  @CreatedBy
  @Column(name = "created_by", updatable = false)
  private Long createdBy;

  @LastModifiedDate
  @Column(name = "updated_at")
  private Instant updatedAt;

  @LastModifiedBy
  @Column(name = "updated_by")
  private Long updatedBy;

  @Transient
  @Getter(AccessLevel.NONE)
  private boolean modifiedKept;

  @Transient
  @Getter(AccessLevel.NONE)
  private Instant keptUpdatedAt;

  @Transient
  @Getter(AccessLevel.NONE)
  private Long keptUpdatedBy;

  // 저장 전에 응답을 만들거나 로그인 정보가 없는 협업 서버 요청처럼 작업자를 직접 알려 줘야 할 때 사용
  protected void recordCreated(Long userId) {
    createdAt = Instant.now();
    createdBy = userId;
    updatedAt = createdAt;
    updatedBy = userId;
  }

  protected void recordUpdated(Long userId) {
    updatedAt = Instant.now();
    updatedBy = userId;
    modifiedKept = false;
  }

  // 다른 항목에 맞춘 이름 동기화처럼 사용자가 고친 것으로 보지 않는 변경은 수정 시각·수정자를 그대로 둠
  protected void keepModified() {
    if (modifiedKept) return;
    modifiedKept = true;
    keptUpdatedAt = updatedAt;
    keptUpdatedBy = updatedBy;
  }

  // Auditing 리스너가 채운 다음에 실행됨
  @PreUpdate
  void restoreKeptModified() {
    if (!modifiedKept) return;
    updatedAt = keptUpdatedAt;
    updatedBy = keptUpdatedBy;
    modifiedKept = false;
  }
}
