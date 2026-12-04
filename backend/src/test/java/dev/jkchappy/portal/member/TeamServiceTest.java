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

  // 팀원이 아직 없어도 목록에 있으면 있는 팀
  @Test
  void exists_onlyListedTeams() {
    TeamService service = new TeamService("개발팀,신설팀");

    assertThat(service.exists("신설팀")).isTrue();
    assertThat(service.exists("없는팀")).isFalse();
    assertThat(service.exists(null)).isFalse();
  }
}
