package dev.jkchappy.portal.space;

import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SpaceRepository extends JpaRepository<Space, Long> {

  // 영구 삭제 전 본문 페이지 참조 해제
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query("update Space s set s.homeDocumentId = null where s.id = :id")
  void clearHomeDocument(@Param("id") Long id);

  // 최상위 페이지 행 삭제
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query("delete from Space s where s.id = :id")
  void deleteRow(@Param("id") Long id);

  // 삭제되지 않은 최상위 페이지를 사이드바 표시 순서로 조회 (같은 순서면 이름순)
  List<Space> findByDeletedAtIsNullOrderBySortOrderAscNameAscIdAsc();

  List<Space> findByDeletedAtIsNotNullOrderByDeletedAtDesc();

  // 그 팀의 휴지통 프로젝트 (최근 삭제순)
  List<Space> findByDeletedAtIsNotNullAndTeamOrderByDeletedAtDesc(String team);

  // 보관 기간이 지난 휴지통 최상위 항목, 오래된 것부터
  @Query("select s.id from Space s where s.deletedAt <= :cutoff order by s.deletedAt, s.id")
  List<Long> findExpiredTrashIds(@Param("cutoff") Instant cutoff, Limit limit);

  // 사이드바에 보이는 공간: 삭제되지 않은 그 팀의 공간 (프로젝트는 팀끼리만 공유)
  @Query("select s from Space s where s.deletedAt is null and s.team = :team "
    + "order by s.sortOrder asc, s.name asc, s.id asc")
  List<Space> findVisible(@Param("team") String team);

  // 새 공간을 맨 아래에 두기 위한 지금 가장 큰 순서 (없으면 -1)
  @Query("select coalesce(max(s.sortOrder), -1) from Space s where s.deletedAt is null")
  int findMaxLiveSortOrder();
}
