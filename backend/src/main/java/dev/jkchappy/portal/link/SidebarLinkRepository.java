package dev.jkchappy.portal.link;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SidebarLinkRepository extends JpaRepository<SidebarLink, Long> {

  // 사이드바 표시 순서로 조회 (같은 순서면 먼저 만든 것부터)
  List<SidebarLink> findAllByOrderBySortOrderAscIdAsc();

  // 사이드바에 보이는 링크: 그 팀의 링크 (링크는 팀끼리만 공유)
  @Query("select l from SidebarLink l where l.team = :team order by l.sortOrder asc, l.id asc")
  List<SidebarLink> findVisible(@Param("team") String team);

  // 새 링크를 맨 아래에 두기 위한 그 팀 안의 가장 큰 순서 (없으면 -1)
  @Query("select coalesce(max(l.sortOrder), -1) from SidebarLink l where l.team = :team")
  int findMaxTeamSortOrder(@Param("team") String team);

  // 암호화 전에 평문으로 저장된 계정 정보가 있는 링크 (암호화 값은 "v1:"로 시작)
  @Query("select l from SidebarLink l where l.accountInfo is not null and l.accountInfo not like 'v1:%'")
  List<SidebarLink> findPlainAccountInfo();
}
