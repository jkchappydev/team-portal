package dev.jkchappy.portal.member;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TeamServiceTest {

  // 쉼표 목록에서 공백·빈 칸·중복을 걸러 순서대로 둠
  @Test
  void findAll_parsesCommaList() {
    TeamService service = new TeamService(" 개발팀, 운영팀,,기획팀 ,운영팀 ");

    assertThat(service.findAll()).containsExactly("개발팀", "운영팀", "기획팀");
  }

  // 하위 팀 설정: 팀 목록 순서대로, 하위 팀이 없는 팀은 빈 목록, 목록에 없는 팀의 하위 팀은 버림
  @Test
  void findSubTeams_parsesConfig() {
    TeamService service = new TeamService("가팀,나팀", " 가팀 = 하위1 | 하위2 |하위1 ; 없는팀=하위3");

    assertThat(service.findSubTeams()).containsExactly(
      java.util.Map.entry("가팀", java.util.List.of("하위1", "하위2")), java.util.Map.entry("나팀", java.util.List.of()));
    assertThat(service.subTeamsOf("가팀")).containsExactly("하위1", "하위2");
    assertThat(service.subTeamsOf(null)).isEmpty();
  }

  // 팀원이 아직 없어도 목록에 있으면 있는 팀
  @Test
  void exists_onlyListedTeams() {
    TeamService service = new TeamService("개발팀,신설팀");

    assertThat(service.exists("신설팀")).isTrue();
    assertThat(service.exists("없는팀")).isFalse();
    assertThat(service.exists(null)).isFalse();
  }

  // 관리자·개발자만 다른 팀을 고를 수 있고, 일반 팀원은 늘 자기 팀
  @Test
  void resolve_onlyAdminOrDeveloperCanPickTeam() {
    TeamService service = new TeamService("개발팀,운영팀");
    Member plain = Member.create("팀원");
    plain.changeTeam("개발팀");
    Member developer = Member.create("개발자");
    developer.grantDeveloper();
    developer.changeTeam("개발팀");

    assertThat(service.resolve(plain, "운영팀")).isEqualTo("개발팀");
    assertThat(service.resolve(developer, "운영팀")).isEqualTo("운영팀");
    assertThat(service.resolve(developer, null)).isEqualTo("개발팀");
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.resolve(developer, "없는팀"))
      .isInstanceOf(dev.jkchappy.portal.common.BusinessException.class);
  }
}
