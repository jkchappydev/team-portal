package dev.jkchappy.portal.link;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

// 기동 시 평문 전환이 실제 DB 값까지 바꾸는지 (서비스·암호화기를 실제 빈으로)
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, SidebarLinkService.class, AccountInfoCipher.class})
class AccountInfoEncryptionIntegrationTest {

  @Autowired private SidebarLinkRepository linkRepository;
  @Autowired private MemberRepository memberRepository;
  @Autowired private SidebarLinkService linkService;
  @Autowired private JdbcTemplate jdbc;
  @MockitoBean private TeamService teamService;

  @Test
  void encryptPlainAccountInfo_updatesDatabase() {
    Long me = memberRepository.save(Member.create("작성자")).getId();
    Long id = linkRepository.saveAndFlush(SidebarLink.create("젠킨스", "https://ci.example.com", null, "아이디 admin", 0, me, "운영팀")).getId();

    assertThat(linkService.encryptPlainAccountInfo()).isEqualTo(1);
    linkRepository.flush();

    String stored = jdbc.queryForObject("select account_info from sidebar_link where id = ?", String.class, id);
    assertThat(stored).startsWith("v1:");
  }
}
