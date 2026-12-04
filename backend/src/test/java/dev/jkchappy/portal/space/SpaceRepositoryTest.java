package dev.jkchappy.portal.space;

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
class SpaceRepositoryTest {

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private MemberRepository memberRepository;

  private Space save(String name, String team, int sortOrder, Long createdBy) {
    Space space = Space.create(name, null, SpaceKind.PAGE, SpaceSection.INTERNAL, createdBy, team);
    space.changeSortOrder(sortOrder);
    return spaceRepository.save(space);
  }

  // 공통(팀 없음)과 고른 팀의 공간만 순서대로 보이고, 다른 팀·삭제한 공간은 빠짐
  @Test
  void findVisible_returnsCommonAndTeamSpacesInOrder() {
    Long me = memberRepository.save(Member.create("작성자")).getId();
    save("공통", null, 0, me);
    save("운영팀 공간", "운영팀", 1, me);
    save("기획팀 공간", "기획팀", 2, me);
    save("지운 공통", null, 3, me).softDelete();
    spaceRepository.flush();

    assertThat(spaceRepository.findVisible("운영팀")).extracting(Space::getName).containsExactly("공통", "운영팀 공간");
    // 팀이 정해지지 않은 사람은 공통만
    assertThat(spaceRepository.findVisible(null)).extracting(Space::getName).containsExactly("공통");
    // 지운 공간은 가장 큰 순서에서도 빠짐
    assertThat(spaceRepository.findMaxLiveSortOrder()).isEqualTo(2);
  }

  @Test
  void findMaxLiveSortOrder_withoutSpaces_isMinusOne() {
    assertThat(spaceRepository.findMaxLiveSortOrder()).isEqualTo(-1);
  }
}
