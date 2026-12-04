package dev.jkchappy.portal.link;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class SidebarLinkRepositoryTest {

  @Autowired
  private SidebarLinkRepository linkRepository;

  @Autowired
  private MemberRepository memberRepository;

  // 공통(팀 없음)과 고른 팀의 링크만 순서대로 보이고, 새 링크 순서는 같은 범위 안에서 계산
  @Test
  void findVisible_andMaxSortOrder_areScopedByTeam() {
    Long me = memberRepository.save(Member.create("작성자")).getId();
    linkRepository.save(SidebarLink.create("공통 위키", "https://wiki.example.com", null, null, 3, me));
    linkRepository.save(SidebarLink.create("운영 대시보드", "https://ops.example.com", null, null, 0, me, "운영팀"));
    linkRepository.save(SidebarLink.create("기획 보드", "https://plan.example.com", null, null, 7, me, "기획팀"));
    linkRepository.flush();

    assertThat(linkRepository.findVisible("운영팀")).extracting(SidebarLink::getTitle).containsExactly("운영 대시보드", "공통 위키");
    assertThat(linkRepository.findVisible(null)).extracting(SidebarLink::getTitle).containsExactly("공통 위키");
    assertThat(linkRepository.findMaxCommonSortOrder()).isEqualTo(3);
    assertThat(linkRepository.findMaxTeamSortOrder("기획팀")).isEqualTo(7);
    assertThat(linkRepository.findMaxTeamSortOrder("없는팀")).isEqualTo(-1);
  }
}
