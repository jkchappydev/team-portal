package dev.jkchappy.portal.team;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.member.JdbcTeamCatalog;
import dev.jkchappy.portal.member.JobRank;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

// 마이그레이션으로 개발팀(소속 문화플랫폼사업팀·Ebook개발사업팀)·운영부·기획부(각 소속 포함)가 이 순서로 들어 있는 상태에서 시작
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, TeamAdminService.class, JdbcTeamCatalog.class, TeamService.class})
class TeamAdminServiceTest {

  @Autowired
  private TeamAdminService service;

  @Autowired
  private TeamService teamService;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  private Long teamId(String name) {
    return service.list().stream().filter(t -> t.name().equals(name)).findFirst().orElseThrow().id();
  }

  private Long subTeamId(String team, String name) {
    return service.list().stream().filter(t -> t.name().equals(team)).findFirst().orElseThrow()
      .subTeams().stream().filter(s -> s.name().equals(name)).findFirst().orElseThrow().id();
  }

  @Test
  void createTeam_addsAtBottom_andRejectsDuplicateOrBlank() {
    service.createTeam(" 신설팀 ");

    assertThat(teamService.findAll()).containsExactly("개발팀", "문화콘텐츠운영부", "문화콘텐츠기획부", "신설팀");
    assertThat(teamService.subTeamsOf("신설팀")).isEmpty();
    assertThatThrownBy(() -> service.createTeam("신설팀")).isInstanceOf(BusinessException.class).hasMessage("이미 있는 팀 이름입니다.");
    assertThatThrownBy(() -> service.createTeam("  ")).isInstanceOf(BusinessException.class);
  }

  // 이름을 바꾸면 팀원 소속, 프로젝트·링크의 팀, 외부 연락처 등록팀도 함께 바뀜
  @Test
  void renameTeam_updatesEveryPlaceThatStoresTheName() {
    Member member = Member.create("팀원");
    member.changeTeam("문화콘텐츠기획부");
    Long memberId = memberRepository.saveAndFlush(member).getId();
    jdbcTemplate.update("insert into external_contact (name, sort_order, created_by, created_at, updated_at, registration_team) "
      + "values ('홍길동', 0, ?, now(), now(), '문화콘텐츠기획부')", memberId);

    service.renameTeam(teamId("문화콘텐츠기획부"), "콘텐츠기획팀");

    assertThat(teamService.findAll()).containsExactly("개발팀", "문화콘텐츠운영부", "콘텐츠기획팀");
    assertThat(jdbcTemplate.queryForObject("select team from member where id = ?", String.class, memberId)).isEqualTo("콘텐츠기획팀");
    assertThat(jdbcTemplate.queryForObject("select registration_team from external_contact where name = '홍길동'", String.class))
      .isEqualTo("콘텐츠기획팀");
    assertThatThrownBy(() -> service.renameTeam(teamId("콘텐츠기획팀"), "문화콘텐츠운영부")).isInstanceOf(BusinessException.class);
  }

  // 부서 이름을 바꾸면 부서원에 저장된 부서 이름도 함께 바뀜
  @Test
  void renameDepartment_updatesMembers() {
    Member member = Member.create("부서원");
    member.changeDepartment("문화콘텐츠사업부");
    member.changeJobRank(JobRank.EXECUTIVE);
    Long memberId = memberRepository.saveAndFlush(member).getId();

    assertThat(service.renameDepartment(" 콘텐츠본부 ")).isEqualTo("콘텐츠본부");

    assertThat(service.departmentName()).isEqualTo("콘텐츠본부");
    assertThat(jdbcTemplate.queryForObject("select department from member where id = ?", String.class, memberId)).isEqualTo("콘텐츠본부");
    assertThatThrownBy(() -> service.renameDepartment(" ")).isInstanceOf(BusinessException.class);
  }

  // 부서원이 있는 팀은 지울 수 없고, 아무도 안 쓰는 팀은 소속과 함께 지워짐
  @Test
  void deleteTeam_onlyWhenUnused() {
    Member member = Member.create("팀원");
    member.changeTeam("문화콘텐츠운영부");
    memberRepository.saveAndFlush(member);

    assertThatThrownBy(() -> service.deleteTeam(teamId("문화콘텐츠운영부")))
      .isInstanceOf(BusinessException.class).hasMessageContaining("부서원 1명");

    service.createTeam("임시팀");
    service.createSubTeam(teamId("임시팀"), "임시소속");
    service.deleteTeam(teamId("임시팀"));
    assertThat(teamService.findAll()).doesNotContain("임시팀");
    assertThat(jdbcTemplate.queryForObject("select count(*) from sub_team where name = '임시소속'", Integer.class)).isZero();
  }

  @Test
  void moveTeam_changesOrder() {
    service.moveTeam(teamId("문화콘텐츠운영부"), 0);

    assertThat(teamService.findAll()).containsExactly("문화콘텐츠운영부", "개발팀", "문화콘텐츠기획부");
  }

  // 소속: 팀마다 따로 추가·이름 변경(팀원 소속 값도 함께)·순서 변경, 그 소속인 부서원이 있으면 삭제 불가
  @Test
  void subTeams_addRenameMoveDelete() {
    Long dev = teamId("개발팀");
    Member member = Member.create("팀원");
    member.changeTeam("개발팀");
    member.changeSubTeam("문화플랫폼사업팀");
    Long memberId = memberRepository.saveAndFlush(member).getId();

    service.createSubTeam(dev, "신규소속");
    assertThat(teamService.subTeamsOf("개발팀")).containsExactly("문화플랫폼사업팀", "Ebook개발사업팀", "신규소속");
    assertThatThrownBy(() -> service.createSubTeam(dev, "신규소속")).isInstanceOf(BusinessException.class);

    service.renameSubTeam(subTeamId("개발팀", "문화플랫폼사업팀"), "플랫폼사업팀");
    assertThat(jdbcTemplate.queryForObject("select sub_team from member where id = ?", String.class, memberId)).isEqualTo("플랫폼사업팀");

    service.moveSubTeam(subTeamId("개발팀", "신규소속"), 0);
    assertThat(teamService.subTeamsOf("개발팀")).containsExactly("신규소속", "플랫폼사업팀", "Ebook개발사업팀");

    assertThatThrownBy(() -> service.deleteSubTeam(subTeamId("개발팀", "플랫폼사업팀")))
      .isInstanceOf(BusinessException.class).hasMessageContaining("부서원 1명");
    service.deleteSubTeam(subTeamId("개발팀", "신규소속"));
    assertThat(teamService.subTeamsOf("개발팀")).isEqualTo(List.of("플랫폼사업팀", "Ebook개발사업팀"));
    assertThat(service.list().get(0).subTeams().get(0).memberCount()).isEqualTo(1);
  }
}
