package dev.jkchappy.portal.team;

import java.util.List;

// 팀 관리 화면의 팀 한 줄 (memberCount: 이 팀 팀원 수, 소속도 같음)
public record TeamAdminItem(Long id, String name, int memberCount, List<SubTeam> subTeams) {

  public record SubTeam(Long id, String name, int memberCount) {
  }
}
