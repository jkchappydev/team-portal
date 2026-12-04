package dev.jkchappy.portal.link;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SidebarLinkRepository extends JpaRepository<SidebarLink, Long> {

  // 사이드바 표시 순서로 조회 (같은 순서면 먼저 만든 것부터)
  List<SidebarLink> findAllByOrderBySortOrderAscIdAsc();

  // 사이드바에 보이는 링크: 공통(팀 없음)과 그 팀의 링크 (팀이 없으면 공통만)
  @Query("select l from SidebarLink l where l.team is null or l.team = :team order by l.sortOrder asc, l.id asc")
  List<SidebarLink> findVisible(@Param("team") String team);

  // 새 링크를 맨 아래에 두기 위한 같은 범위(공통 또는 그 팀) 안의 가장 큰 순서 (없으면 -1)
  @Query("select coalesce(max(l.sortOrder), -1) from SidebarLink l where l.team is null")
  int findMaxCommonSortOrder();

  @Query("select coalesce(max(l.sortOrder), -1) from SidebarLink l where l.team = :team")
  int findMaxTeamSortOrder(@Param("team") String team);
}
