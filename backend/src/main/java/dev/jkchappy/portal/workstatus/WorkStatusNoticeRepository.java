package dev.jkchappy.portal.workstatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;

public interface WorkStatusNoticeRepository extends JpaRepository<WorkStatusNotice, Long> {

  // 바꾼 본인을 뺀 모든 팀원(비활성·삭제 제외)에게 알림을 한 번에 남김 (사람마다 따로 저장하지 않음)
  @Modifying
  @Query(value = "insert into work_status_notice "
    + "(recipient_id, actor_id, action, label, start_date, end_date, created_at) "
    + "select m.id, :actorId, :action, :label, :startDate, :endDate, :now from member m "
    + "where m.active and m.deleted_on is null and m.id <> :actorId", nativeQuery = true)
  int insertForAllMembers(@Param("actorId") Long actorId, @Param("action") String action, @Param("label") String label,
    @Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate, @Param("now") Instant now);

  // 받는 사람이 아직 확인하지 않은 since 이후 알림, 최근순
  List<WorkStatusNotice> findByRecipientIdAndReadAtIsNullAndCreatedAtAfterOrderByCreatedAtDescIdDesc(
    Long recipientId, Instant since, Limit limit);

  Optional<WorkStatusNotice> findByIdAndRecipientId(Long id, Long recipientId);

  @Modifying
  @Query("update WorkStatusNotice n set n.readAt = :now where n.recipientId = :recipientId and n.readAt is null")
  int markAllRead(@Param("recipientId") Long recipientId, @Param("now") Instant now);
}
