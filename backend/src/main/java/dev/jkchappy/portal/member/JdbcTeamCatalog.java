package dev.jkchappy.portal.member;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

// team·sub_team 표에서 읽음 (팀은 몇 개뿐이라 요청마다 읽어도 가벼움)
@Component
@RequiredArgsConstructor
public class JdbcTeamCatalog implements TeamCatalog {

  private final JdbcTemplate jdbcTemplate;

  @Override
  public List<String> teams() {
    return jdbcTemplate.queryForList("select name from team order by sort_order, id", String.class);
  }

  @Override
  public Map<String, List<String>> subTeams() {
    Map<String, List<String>> result = new LinkedHashMap<>();
    teams().forEach(team -> result.put(team, new java.util.ArrayList<>()));
    jdbcTemplate.query("select t.name, s.name from sub_team s join team t on t.id = s.team_id order by t.sort_order, t.id, s.sort_order, s.id",
      rs -> {
        result.computeIfAbsent(rs.getString(1), key -> new java.util.ArrayList<>()).add(rs.getString(2));
      });
    return result;
  }
}
