package dev.jkchappy.portal.workstatus;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WorkStatusNoticeRepository extends JpaRepository<WorkStatusNotice, Long> {

  // memberId가 아직 확인하지 않은 since 이후 알림, 최근순 (본인이 바꾼 것과 본인이 등록되기 전의 알림 제외)
  // since·모두 확인한 시각·등록 시각 중 가장 늦은 때부터만 읽어, 쌓인 알림 수와 관계없이 빠름
  @Query(value = "select n.* from work_status_notice n where n.created_at > greatest(cast(:since as timestamptz), "
    + "(select u.read_until from work_status_notice_read_until u where u.member_id = :memberId), "
    + "(select m.created_at from member m where m.id = :memberId)) "
    + "and n.actor_id <> :memberId "
    + "and not exists (select 1 from work_status_notice_read r where r.member_id = :memberId and r.notice_id = n.id) "
    + "order by n.created_at desc, n.id desc limit :limit", nativeQuery = true)
  List<WorkStatusNotice> findUnread(@Param("memberId") Long memberId, @Param("since") Instant since,
    @Param("limit") int limit);

  // 알림 하나 확인 (이미 확인했으면 그대로)
  @Modifying
  @Query(value = "insert into work_status_notice_read (member_id, notice_id) values (:memberId, :noticeId) "
    + "on conflict do nothing", nativeQuery = true)
  void markRead(@Param("memberId") Long memberId, @Param("noticeId") Long noticeId);

  // 지금까지 저장된 알림을 모두 확인 (사람마다 한 행만 유지, 지금 시각이 아닌 마지막 알림 시각이라 저장 중인 새 알림은 남음)
  @Modifying
  @Query(value = "insert into work_status_notice_read_until (member_id, read_until) "
    + "select :memberId, max(n.created_at) from work_status_notice n having max(n.created_at) is not null "
    + "on conflict (member_id) do update "
    + "set read_until = greatest(work_status_notice_read_until.read_until, excluded.read_until)", nativeQuery = true)
  void markAllRead(@Param("memberId") Long memberId);

  // 모두 확인한 시각에 포함되어 필요 없어진 하나씩 확인한 기록 정리
  @Modifying
  @Query(value = "delete from work_status_notice_read r using work_status_notice n, work_status_notice_read_until u "
    + "where r.member_id = :memberId and u.member_id = r.member_id and n.id = r.notice_id "
    + "and n.created_at <= u.read_until", nativeQuery = true)
  void deleteReadsBeforeReadUntil(@Param("memberId") Long memberId);
}
