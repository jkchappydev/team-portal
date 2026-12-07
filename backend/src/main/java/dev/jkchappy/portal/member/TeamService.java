package dev.jkchappy.portal.member;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

// 부서 아래 팀 목록 (팀원이 아직 없는 새 팀도 고를 수 있게 설정으로 관리, 환경변수 PORTAL_TEAMS에 쉼표로 나열)
@Service
public class TeamService {

  private final List<String> teams;
  // 팀별 하위 팀 (환경변수 PORTAL_SUB_TEAMS: "팀=하위1|하위2;팀=하위3", 하위 팀이 없는 팀은 빈 목록)
  private final Map<String, List<String>> subTeams;

  // 하위 팀 없이 팀 목록만 (테스트·간단한 설정용)
  public TeamService(String teams) {
    this(teams, "");
  }

  @Autowired
  public TeamService(@Value("${portal.teams:문화컨텐츠개발팀,문화컨텐츠기획팀,문화컨텐츠운영팀}") String teams,
    @Value("${portal.sub-teams:문화컨텐츠개발팀=문화플랫폼사업팀|Ebook개발사업팀}") String subTeams) {
    this.teams = Arrays.stream(teams.split(",")).map(String::trim).filter(team -> !team.isEmpty()).distinct().toList();
    this.subTeams = parseSubTeams(this.teams, subTeams);
  }

  // 팀 목록 순서대로, 팀 목록에 없는 팀의 하위 팀은 버림
  private static Map<String, List<String>> parseSubTeams(List<String> teams, String config) {
    Map<String, List<String>> parsed = new LinkedHashMap<>();
    for (String entry : config.split(";")) {
      int eq = entry.indexOf("=");
      if (eq < 0) continue;
      String team = entry.substring(0, eq).trim();
      List<String> names = Arrays.stream(entry.substring(eq + 1).split("\\|")).map(String::trim)
        .filter(name -> !name.isEmpty()).distinct().toList();
      if (teams.contains(team)) parsed.put(team, names);
    }
    Map<String, List<String>> result = new LinkedHashMap<>();
    teams.forEach(team -> result.put(team, parsed.getOrDefault(team, List.of())));
    return Collections.unmodifiableMap(result);
  }

  public Map<String, List<String>> findSubTeams() {
    return subTeams;
  }

  public List<String> subTeamsOf(String team) {
    return team == null ? List.of() : subTeams.getOrDefault(team, List.of());
  }

  public List<String> findAll() {
    return teams;
  }

  public boolean exists(String team) {
    return team != null && teams.contains(team);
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
