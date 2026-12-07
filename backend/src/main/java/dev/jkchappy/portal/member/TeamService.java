package dev.jkchappy.portal.member;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

// 부서 아래 팀과 팀별 소속(하위 팀) 목록 (관리자가 팀 관리 화면에서 바꿈, 팀원이 아직 없는 새 팀도 고를 수 있음)
@Service
public class TeamService {

  private final TeamCatalog catalog;

  @Autowired
  public TeamService(TeamCatalog catalog) {
    this.catalog = catalog;
  }

  // 테스트용: 쉼표 목록의 팀만 (소속 없음)
  public TeamService(String teams) {
    this(teams, "");
  }

  // 테스트용: 쉼표 목록의 팀과 "팀=소속1|소속2;팀=소속3" 형식의 소속
  public TeamService(String teams, String subTeams) {
    this(fixed(teams, subTeams));
  }

  private static TeamCatalog fixed(String teamConfig, String subTeamConfig) {
    List<String> teams = Arrays.stream(teamConfig.split(",")).map(String::trim).filter(team -> !team.isEmpty()).distinct().toList();
    Map<String, List<String>> parsed = new LinkedHashMap<>();
    for (String entry : subTeamConfig.split(";")) {
      int eq = entry.indexOf("=");
      if (eq < 0) continue;
      String team = entry.substring(0, eq).trim();
      List<String> names = Arrays.stream(entry.substring(eq + 1).split("\\|")).map(String::trim)
        .filter(name -> !name.isEmpty()).distinct().toList();
      if (teams.contains(team)) parsed.put(team, names);
    }
    Map<String, List<String>> subTeams = new LinkedHashMap<>();
    teams.forEach(team -> subTeams.put(team, parsed.getOrDefault(team, List.of())));
    Map<String, List<String>> readOnly = Collections.unmodifiableMap(subTeams);
    return new TeamCatalog() {
      @Override
      public List<String> teams() {
        return teams;
      }

      @Override
      public Map<String, List<String>> subTeams() {
        return readOnly;
      }
    };
  }

  public List<String> findAll() {
    return catalog.teams();
  }

  public Map<String, List<String>> findSubTeams() {
    return catalog.subTeams();
  }

  public List<String> subTeamsOf(String team) {
    return team == null ? List.of() : catalog.subTeams().getOrDefault(team, List.of());
  }

  public boolean exists(String team) {
    return team != null && catalog.teams().contains(team);
  }

  // 화면에서 볼 팀: 관리자·개발자는 고른 팀(안 고르면 자기 팀), 그 외는 자기 팀 (팀이 없으면 null)
  public String resolve(Member member, String requestedTeam) {
    if (!member.isAdmin() && !member.isDeveloper()) return member.getTeam();
    if (requestedTeam == null || requestedTeam.isBlank()) return member.getTeam();
    if (!exists(requestedTeam)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "등록된 팀만 선택할 수 있습니다.");
    }
    return requestedTeam;
  }
}
