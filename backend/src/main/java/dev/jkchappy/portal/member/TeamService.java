package dev.jkchappy.portal.member;

import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

// 부서 아래 팀 목록 (팀원이 아직 없는 새 팀도 고를 수 있게 설정으로 관리, 환경변수 PORTAL_TEAMS에 쉼표로 나열)
@Service
public class TeamService {

  private final List<String> teams;

  public TeamService(@Value("${portal.teams:개발팀,운영팀,기획팀}") String teams) {
    this.teams = Arrays.stream(teams.split(",")).map(String::trim).filter(team -> !team.isEmpty()).distinct().toList();
  }

  public List<String> findAll() {
    return teams;
  }

  public boolean exists(String team) {
    return team != null && teams.contains(team);
  }
}
