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

  // 고른 팀의 링크만 순서대로 보이고(팀 없는 링크는 어느 팀에도 안 보임), 새 링크 순서는 그 팀 안에서 계산
  @Test
  void findVisible_andMaxSortOrder_areScopedByTeam() {
    Long me = memberRepository.save(Member.create("작성자")).getId();
    linkRepository.save(SidebarLink.create("공통 위키", "https://wiki.example.com", null, null, 3, me));
    linkRepository.save(SidebarLink.create("운영 대시보드", "https://ops.example.com", null, null, 0, me, "운영팀"));
    linkRepository.save(SidebarLink.create("기획 보드", "https://plan.example.com", null, null, 7, me, "기획팀"));
    linkRepository.save(SidebarLink.create("운영 위키", "https://ops-wiki.example.com", null, null, 2, me, "운영팀"));
    linkRepository.flush();

    assertThat(linkRepository.findVisible("운영팀")).extracting(SidebarLink::getTitle).containsExactly("운영 대시보드", "운영 위키");
    assertThat(linkRepository.findVisible(null)).isEmpty();
    assertThat(linkRepository.findMaxTeamSortOrder("기획팀")).isEqualTo(7);
    assertThat(linkRepository.findMaxTeamSortOrder("없는팀")).isEqualTo(-1);
  }

  // 평문으로 남은 계정 정보만 찾음 (암호화 값·없는 값은 제외)
  @Test
  void findPlainAccountInfo_returnsOnlyUnencryptedRows() {
    Long me = memberRepository.save(Member.create("작성자")).getId();
    linkRepository.save(SidebarLink.create("평문", "https://a.example.com", null, "아이디 admin", 0, me, "운영팀"));
    linkRepository.save(SidebarLink.create("암호화", "https://b.example.com", null, "v1:abc", 1, me, "운영팀"));
    linkRepository.save(SidebarLink.create("없음", "https://c.example.com", null, null, 2, me, "운영팀"));
    linkRepository.flush();

    assertThat(linkRepository.findPlainAccountInfo()).extracting(SidebarLink::getTitle).containsExactly("평문");
  }
}
