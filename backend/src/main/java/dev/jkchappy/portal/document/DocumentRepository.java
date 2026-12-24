package dev.jkchappy.portal.document;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentRepository extends JpaRepository<Document, Long> {

  // 네이티브 쿼리로 Document를 읽을 때 쓰는 컬럼 (d.*는 본문까지 읽으므로 쓰지 않음, Document에 컬럼을 추가하면 여기에도 추가)
  String COLUMNS = "d.id, d.space_id, d.parent_id, d.kind, d.attachment_id, d.sort_order, d.title, d.icon, d.cover, "
    + "d.deleted_at, d.properties_initialized, d.created_at, d.created_by, d.updated_at, d.updated_by ";

  // 공동 편집 본문
  interface ContentRow {
    Long getId();

    byte[] getContentState();
  }

  @Query(value = "select d.id as id, d.content_state as contentState from document d where d.id = :id", nativeQuery = true)
  Optional<ContentRow> findContent(@Param("id") Long id);

  // 협업 저장: 본문 상태, 검색용 평문, 수정자, 수정 시각만 바꿈 (바꾼 행 수를 돌려줌)
  @Modifying(flushAutomatically = true)
  @Query(value = "update document set content_state = :state, plain_text = :plainText, updated_by = :updatedBy, "
    + "updated_at = :updatedAt where id = :id", nativeQuery = true)
  int updateContent(@Param("id") Long id, @Param("state") byte[] state, @Param("plainText") String plainText,
    @Param("updatedBy") Long updatedBy, @Param("updatedAt") Instant updatedAt);

  // 페이지 복제: 원본의 본문을 사본에 복사 (수정 시각은 그대로)
  @Modifying(flushAutomatically = true)
  @Query(value = "update document t set content_state = s.content_state, plain_text = s.plain_text "
    + "from document s where s.id = :sourceId and t.id = :targetId", nativeQuery = true)
  void copyContent(@Param("sourceId") Long sourceId, @Param("targetId") Long targetId);

  // 문서들 중 상위 페이지가 휴지통에 있어 숨겨진 문서 ID (문서 수와 관계없이 쿼리 한 번, 순환 데이터 방어로 50단계까지)
  @Query(value = "with recursive up as ("
    + "select d.id as document_id, d.parent_id as ancestor_id, 1 as depth from document d "
    + "where d.id in (:ids) and d.parent_id is not null "
    + "union all select up.document_id, a.parent_id, up.depth + 1 from up join document a on a.id = up.ancestor_id "
    + "where a.deleted_at is null and a.parent_id is not null and up.depth < 50) "
    + "select distinct up.document_id from up join document a on a.id = up.ancestor_id where a.deleted_at is not null",
    nativeQuery = true)
  List<Long> findIdsUnderTrash(@Param("ids") Collection<Long> ids);

  // 기본 속성을 아직 만들지 않은 페이지만 표시를 바꿈 (바꾼 행 수가 1일 때만 기본 속성을 만들어 동시 요청에도 한 번만)
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query("update Document d set d.propertiesInitialized = true where d.id = :id and d.propertiesInitialized = false")
  int markPropertiesInitialized(@Param("id") Long id);

  // 최상위 페이지 안의 모든 페이지 (삭제 여부 무관, 영구 삭제 대상 수집용)
  List<Document> findBySpaceId(Long spaceId);

  // 영구 삭제 전 파일 항목과 첨부 사이의 상호 참조 해제
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query("update Document d set d.attachmentId = null where d.id in :ids")
  void clearAttachmentIds(@Param("ids") Collection<Long> ids);

  // 페이지 일괄 삭제 (같은 문장 안의 상위·하위 참조는 문장 끝에서 검사)
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query("delete from Document d where d.id in :ids")
  void deleteByIds(@Param("ids") Collection<Long> ids);

  // 프로젝트 안의 삭제되지 않은 페이지를 표시 순서로 조회 (같은 순서면 먼저 만든 페이지가 위)
  List<Document> findBySpaceIdAndDeletedAtIsNullOrderBySortOrderAscCreatedAtAscIdAsc(Long spaceId);

  // 그 팀 프로젝트의 삭제된 문서 (소속 공간이 살아 있는 것만) 최근 삭제순
  @Query("select d from Document d where d.deletedAt is not null "
    + "and d.spaceId in (select s.id from Space s where s.deletedAt is null and s.team = :team) "
    + "order by d.deletedAt desc")
  List<Document> findTrashed(@Param("team") String team);

  // 보관 기간이 지난 휴지통 페이지 (휴지통 화면에 보이는 것만: 삭제된 최상위 안의 페이지와 WBS 항목 제외), 오래된 것부터
  // (WBS는 ScheduleCleanupService가 쓰이지 않는 것을 따로 정리)
  @Query("select d.id from Document d where d.deletedAt <= :cutoff "
    + "and d.kind <> dev.jkchappy.portal.document.DocumentKind.WBS "
    + "and d.spaceId in (select s.id from Space s where s.deletedAt is null) order by d.deletedAt, d.id")
  List<Long> findExpiredTrashIds(@Param("cutoff") Instant cutoff, Limit limit);

  // 소속 페이지가 휴지통에 있어 보이지 않는 일정(WBS)을, 본문에서 그 일정을 쓰는 살아 있는 페이지 아래로 옮김
  // (옮기거나 복사한 일정 블록이 원래 페이지와 함께 사라지지 않게, 페이지·프로젝트를 삭제하거나 복원한 뒤 호출)
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query(value = "with recursive hidden(id) as ("
    + "select d.id from document d join space s on s.id = d.space_id where d.deleted_at is not null or s.deleted_at is not null "
    + "union select c.id from document c join hidden h on c.parent_id = h.id), "
    + "target as (select distinct on (r.schedule_id) r.schedule_id, p.space_id, "
    + "case when s.home_document_id = p.id then null else p.id end as parent_id "
    + "from document_schedule r join document p on p.id = r.document_id join space s on s.id = p.space_id "
    + "where r.schedule_id in (select id from hidden) and p.id not in (select id from hidden) and p.kind = 'PAGE' "
    + "order by r.schedule_id, p.id) "
    + "update document w set parent_id = t.parent_id, space_id = t.space_id from target t "
    + "where w.id = t.schedule_id and w.deleted_at is null", nativeQuery = true)
  int rehomeHiddenSchedules();

  // 함께 영구 삭제하려는 문서 중 그 밖의 페이지(휴지통 포함) 본문도 쓰는 일정
  @Query(value = "select distinct r.schedule_id from document_schedule r join document p on p.id = r.document_id "
    + "where r.schedule_id in (:ids) and r.document_id not in (:ids) and p.kind = 'PAGE'", nativeQuery = true)
  List<Long> findSchedulesUsedOutside(@Param("ids") Collection<Long> ids);

  // 위 일정을 그 일정을 쓰는 밖의 페이지 아래로 옮김
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query(value = "update document w set parent_id = t.parent_id, space_id = t.space_id from ("
    + "select distinct on (r.schedule_id) r.schedule_id, p.space_id, "
    + "case when s.home_document_id = p.id then null else p.id end as parent_id "
    + "from document_schedule r join document p on p.id = r.document_id join space s on s.id = p.space_id "
    + "where r.schedule_id in (:scheduleIds) and r.document_id not in (:ids) and p.kind = 'PAGE' "
    + "order by r.schedule_id, p.id) t where w.id = t.schedule_id", nativeQuery = true)
  void rehomeSchedulesOutside(@Param("scheduleIds") Collection<Long> scheduleIds, @Param("ids") Collection<Long> ids);

  // 공간별 삭제되지 않은 하위 페이지 수 (프로젝트 본문 페이지 제외)
  @Query("select d.spaceId, count(d) from Document d where d.deletedAt is null "
    + "and d.spaceId in :spaceIds "
    + "and not exists (select 1 from Space s where s.homeDocumentId = d.id) "
    + "and d.kind <> dev.jkchappy.portal.document.DocumentKind.WBS "
    + "group by d.spaceId")
  List<Object[]> countLiveBySpaceIds(@Param("spaceIds") Collection<Long> spaceIds);

  // 제목, 본문 평문 또는 본문에 넣은 일정(바로 아래 WBS)의 작업명에 pattern(LIKE 패턴, 이스케이프 문자 \)이 포함된 페이지
  // WBS 항목 자체와 삭제된 문서·삭제된 공간 제외
  @Query(value = "select " + COLUMNS + "from document d join space s on s.id = d.space_id "
    + "where d.deleted_at is null and s.deleted_at is null and d.kind <> 'WBS' and s.team = :team "
    + "and (d.title ilike :pattern escape '\\' or d.plain_text ilike :pattern escape '\\' "
    + "or exists (select 1 from document w join wbs_task t on t.document_id = w.id "
    + "where w.parent_id = d.id and w.kind = 'WBS' and w.deleted_at is null "
    + "and t.name ilike :pattern escape '\\')) "
    + "order by d.updated_at desc limit 50", nativeQuery = true)
  List<Document> search(@Param("pattern") String pattern, @Param("team") String team);

  // memberId가 아직 확인하지 않은 알림 대상 문서, 최근순 (본문 블록 저장소인 WBS 항목 제외)
  // 프로젝트 알림 설정(없으면 ALL)에 따라 ALL은 since 이후 다른 사람의 수정, ALL·MENTION은 since 이후 다른 사람의 @언급
  // OFF인 프로젝트는 모두 제외
  // 문서 전체를 훑지 않도록 팀 프로젝트를 먼저 고르고, 프로젝트별 최근 수정(공간·수정 시각 인덱스)과 내 언급을 따로 읽어 합침
  @Query(value = "with visible as (select s.id, coalesce(ns.level, 'ALL') as level from space s "
    + "left join notification_setting ns on ns.space_id = s.id and ns.member_id = :memberId "
    + "where s.team = :team and s.deleted_at is null and coalesce(ns.level, 'ALL') <> 'OFF'), "
    + "candidate as (select e.id, e.updated_at as at from visible v cross join lateral ("
    + "select d.id, d.updated_at from document d "
    + "left join document_read r on r.document_id = d.id and r.member_id = :memberId "
    + "where d.space_id = v.id and d.updated_at > :since and d.deleted_at is null and d.kind <> 'WBS' "
    + "and d.updated_by <> :memberId and (r.read_at is null or r.read_at < d.updated_at) "
    + "order by d.updated_at desc limit :limit) e where v.level = 'ALL' "
    + "union all select d.id, greatest(d.updated_at, m.mentioned_at) from document_mention m "
    + "join document d on d.id = m.document_id join visible v on v.id = d.space_id "
    + "left join document_read r on r.document_id = d.id and r.member_id = :memberId "
    + "where m.member_id = :memberId and m.mentioned_by <> :memberId and m.mentioned_at > :since "
    + "and d.deleted_at is null and d.kind <> 'WBS' and (r.read_at is null or r.read_at < m.mentioned_at)), "
    + "latest as (select id, max(at) as at from candidate group by id order by at desc limit :limit) "
    + "select " + COLUMNS + "from latest l join document d on d.id = l.id order by l.at desc", nativeQuery = true)
  List<Document> findUnreadUpdates(@Param("memberId") Long memberId, @Param("since") Instant since,
    @Param("limit") int limit, @Param("team") String team);

  // 그 팀 프로젝트에서 최근에 수정한 페이지·파일 (메인 화면 최근 수정된 게시글), 수정 시각 최신순 (WBS 항목·삭제된 문서·삭제된 공간 제외)
  // 프로젝트마다 최근 limit건만 읽어 합침 (문서 전체를 훑지 않음)
  @Query(value = "select " + COLUMNS + "from space s cross join lateral ("
    + "select e.* from document e where e.space_id = s.id and e.deleted_at is null and e.kind <> 'WBS' "
    + "order by e.updated_at desc, e.id desc limit :limit) d "
    + "where s.deleted_at is null and s.team = :team "
    + "order by d.updated_at desc, d.id desc limit :limit", nativeQuery = true)
  List<Document> findRecentlyUpdated(@Param("team") String team, @Param("limit") int limit);

  // 기존 하위 항목을 본문에 페이지 블록으로 붙일 대상에서 이 문서를 빼고 뺀 행 수를 돌려줌 (1이면 처음 가져감)
  // 본인이 사람 속성(담당자 등)에 지정된 다른 팀의 페이지 (사이드바 공유된 프로젝트, 본문은 빼고 표시에 필요한 값만)
  // 자기 팀과 지금 보는 팀의 페이지는 팀 프로젝트 목록에 이미 보이므로 제외 (팀이 없으면 빈 문자열)
  @Query(value = "select d.id as id, d.space_id as spaceId, d.parent_id as parentId, d.title as title, d.icon as icon, "
    + "d.kind as kind from document d join space s on s.id = d.space_id "
    + "where d.id in (select p.document_id from document_person p where p.member_id = :memberId) "
    + "and d.deleted_at is null and s.deleted_at is null and s.team is not null "
    + "and s.team <> :ownTeam and s.team <> :viewedTeam and d.kind <> 'WBS' "
    + "order by d.id limit :limit", nativeQuery = true)
  List<SharedDocumentRow> findSharedWithMember(@Param("memberId") Long memberId, @Param("ownTeam") String ownTeam,
    @Param("viewedTeam") String viewedTeam, @Param("limit") int limit);

  // 최상위 페이지들 안의 살아 있는 페이지 id와 상위 페이지 id (공유된 페이지끼리 상하위인지 판단용)
  @Query("select d.id, d.parentId from Document d where d.spaceId in :spaceIds and d.deletedAt is null")
  List<Object[]> findLiveParentIds(@Param("spaceIds") Collection<Long> spaceIds);

  // 동시에 두 번 불려도 한 쪽만 1을 받음
  @Modifying
  @Query(value = "delete from page_block_backfill where document_id = :id", nativeQuery = true)
  int claimPageBlockBackfill(@Param("id") Long id);
}
