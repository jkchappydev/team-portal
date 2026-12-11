package dev.jkchappy.portal.link;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.link.dto.LinkRequest;
import dev.jkchappy.portal.link.dto.LinkResponse;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class SidebarLinkServiceTest {

  @Mock
  private SidebarLinkRepository linkRepository;

  // 테스트용 암호화 키 (32바이트)
  static final AccountInfoCipher CIPHER = new AccountInfoCipher(java.util.Base64.getEncoder().encodeToString(new byte[32]));

  private SidebarLinkService service() {
    return new SidebarLinkService(linkRepository, CIPHER);
  }

  private SidebarLink link(long id, int sortOrder) {
    SidebarLink link = SidebarLink.create("링크" + id, "https://example.com/" + id, null, null, sortOrder, 1L);
    ReflectionTestUtils.setField(link, "id", id);
    return link;
  }

  // 제목 앞뒤 공백을 지우고 목록 맨 아래에 놓임
  @Test
  void create_trimsTitleAndGoesLast() {
    when(linkRepository.findMaxTeamSortOrder(null)).thenReturn(4);
    when(linkRepository.save(any(SidebarLink.class))).thenAnswer(inv -> inv.getArgument(0));

    LinkResponse created = service().create(new LinkRequest("https://www.figma.com/files/team", " 디자인 시안 "), 3L);

    assertThat(created.title()).isEqualTo("디자인 시안");
    assertThat(created.url()).isEqualTo("https://www.figma.com/files/team");
    verify(linkRepository).save(org.mockito.ArgumentMatchers.argThat(l -> l.getSortOrder() == 5));
  }

  // 주소 앞 https://가 빠져 있으면 붙여서 저장
  @Test
  void create_withoutScheme_addsHttps() {
    when(linkRepository.save(any(SidebarLink.class))).thenAnswer(inv -> inv.getArgument(0));

    LinkResponse created = service().create(new LinkRequest("  jenkins.example.com/job ", "젠킨스"), 3L);

    assertThat(created.url()).isEqualTo("https://jenkins.example.com/job");
    assertThat(created.title()).isEqualTo("젠킨스");
  }

  // 아이콘은 선택값, 이모지는 그대로 저장하고 비어 있으면 없음
  @Test
  void create_withIcon_keepsEmoji() {
    when(linkRepository.save(any(SidebarLink.class))).thenAnswer(inv -> inv.getArgument(0));

    assertThat(service().create(new LinkRequest("https://figma.com", "피그마", " 🎨 "), 1L).icon()).isEqualTo("🎨");
    assertThat(service().create(new LinkRequest("https://figma.com", "피그마", " "), 1L).icon()).isNull();
    assertThat(service().create(new LinkRequest("https://figma.com", "피그마"), 1L).icon()).isNull();
  }

  // 이미지 주소나 업로드 이미지 형식은 링크 아이콘으로 거부
  @Test
  void create_nonEmojiIcon_throwsInvalidInput() {
    for (String icon : List.of("https://example.com/a.png", "att:12", "a/b")) {
      assertThatThrownBy(() -> service().create(new LinkRequest("https://figma.com", "피그마", icon), 1L))
        .as(icon)
        .isInstanceOfSatisfying(BusinessException.class,
          e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    }
  }

  // 웹 주소가 아니면(javascript:, 빈 호스트 등) 거부
  @Test
  void create_notWebAddress_throwsInvalidInput() {
    for (String url : List.of("javascript:alert(1)", "ftp://files.example.com", "https://", "a b c")) {
      assertThatThrownBy(() -> service().create(new LinkRequest(url, "링크"), 1L))
        .as(url)
        .isInstanceOfSatisfying(BusinessException.class,
          e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    }
  }

  // 제목·주소·아이콘을 함께 수정하고 주소는 추가할 때처럼 https를 붙임
  @Test
  void update_changesTitleUrlAndIcon() {
    SidebarLink target = link(1L, 0);
    when(linkRepository.findById(1L)).thenReturn(Optional.of(target));

    LinkResponse updated = service().update(1L, new LinkRequest(" wiki.example.com/home ", "  사내 위키 ", "📘"), 1L, null);

    assertThat(updated.title()).isEqualTo("사내 위키");
    assertThat(updated.url()).isEqualTo("https://wiki.example.com/home");
    assertThat(updated.icon()).isEqualTo("📘");
    assertThat(target.getUrl()).isEqualTo("https://wiki.example.com/home");
  }

  // 계정 정보는 선택값, 앞뒤 공백만 지우고 줄바꿈은 유지해 암호화 저장, 응답에는 있는지만 실음
  @Test
  void create_accountInfo_isEncryptedAndResponseOnlyTellsPresence() {
    when(linkRepository.save(any(SidebarLink.class))).thenAnswer(inv -> inv.getArgument(0));
    ArgumentCaptor<SidebarLink> saved = ArgumentCaptor.forClass(SidebarLink.class);

    LinkResponse created = service().create(new LinkRequest("https://ci.example.com", "젠킨스", null, "  아이디 admin\n비밀번호 1234 \n"), 1L);

    verify(linkRepository).save(saved.capture());
    String stored = saved.getValue().getAccountInfo();
    assertThat(stored).startsWith("v1:").doesNotContain("admin").doesNotContain("1234");
    assertThat(CIPHER.decrypt(stored)).isEqualTo("아이디 admin\n비밀번호 1234");
    assertThat(created.hasAccountInfo()).isTrue();
    assertThat(service().create(new LinkRequest("https://ci.example.com", "젠킨스", null, " \n "), 1L).hasAccountInfo()).isFalse();
    assertThat(service().create(new LinkRequest("https://ci.example.com", "젠킨스"), 1L).hasAccountInfo()).isFalse();
  }

  // 수정할 때 계정 정보를 바꾸면 암호화해 저장하고, 비우면 없음
  @Test
  void update_changesAndClearsAccountInfo() {
    SidebarLink target = SidebarLink.create("젠킨스", "https://ci.example.com", null, CIPHER.encrypt("아이디 admin"), 0, 1L);
    when(linkRepository.findById(1L)).thenReturn(Optional.of(target));

    assertThat(service().update(1L, new LinkRequest("https://ci.example.com", "젠킨스", null, "아이디 deploy"), 1L, null).hasAccountInfo()).isTrue();
    assertThat(CIPHER.decrypt(target.getAccountInfo())).isEqualTo("아이디 deploy");
    assertThat(service().update(1L, new LinkRequest("https://ci.example.com", "젠킨스", null, ""), 1L, null).hasAccountInfo()).isFalse();
    assertThat(target.getAccountInfo()).isNull();
  }

  // 계정 정보 조회는 복호화한 내용, 전환 전 평문은 그대로, 없으면 null
  @Test
  void findAccountInfo_decryptsStoredValue() {
    when(linkRepository.findById(1L)).thenReturn(Optional.of(
      SidebarLink.create("젠킨스", "https://ci.example.com", null, CIPHER.encrypt("아이디 admin"), 0, 1L)));
    when(linkRepository.findById(2L)).thenReturn(Optional.of(
      SidebarLink.create("위키", "https://wiki.example.com", null, "아이디 legacy", 1, 1L)));
    when(linkRepository.findById(3L)).thenReturn(Optional.of(link(3L, 2)));

    assertThat(service().findAccountInfo(1L, 1L, null).accountInfo()).isEqualTo("아이디 admin");
    assertThat(service().findAccountInfo(2L, 1L, null).accountInfo()).isEqualTo("아이디 legacy");
    assertThat(service().findAccountInfo(3L, 1L, null).accountInfo()).isNull();
  }

  // 다른 팀 링크의 계정 정보는 없는 것으로 처리
  @Test
  void findAccountInfo_otherTeamLink_throwsNotFound() {
    MemberRepository memberRepository = org.mockito.Mockito.mock(MemberRepository.class);
    TeamService teamService = org.mockito.Mockito.mock(TeamService.class);
    Member member = Member.create("요청자");
    when(memberRepository.findById(5L)).thenReturn(Optional.of(member));
    when(teamService.resolve(member, null)).thenReturn("운영팀");
    when(linkRepository.findById(1L)).thenReturn(Optional.of(
      SidebarLink.create("기획 보드", "https://plan.example.com", null, CIPHER.encrypt("아이디 plan"), 0, 1L, "기획팀")));
    SidebarLinkService scoped = new SidebarLinkService(linkRepository, memberRepository, teamService, CIPHER);

    assertThatThrownBy(() -> scoped.findAccountInfo(1L, 5L, null))
      .isInstanceOf(BusinessException.class)
      .extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
  }

  // 다른 팀 링크는 수정·이동·삭제할 수 없고 내용도 그대로
  @Test
  void updateMoveDelete_otherTeamLink_throwsNotFound() {
    MemberRepository memberRepository = org.mockito.Mockito.mock(MemberRepository.class);
    TeamService teamService = org.mockito.Mockito.mock(TeamService.class);
    Member member = Member.create("요청자");
    when(memberRepository.findById(5L)).thenReturn(Optional.of(member));
    when(teamService.resolve(member, null)).thenReturn("운영팀");
    SidebarLink other = SidebarLink.create("기획 보드", "https://plan.example.com", null, null, 3, 1L, "기획팀");
    when(linkRepository.findById(1L)).thenReturn(Optional.of(other));
    SidebarLinkService scoped = new SidebarLinkService(linkRepository, memberRepository, teamService, CIPHER);

    assertThatThrownBy(() -> scoped.update(1L, new LinkRequest("https://evil.example.com", "기획 보드", null), 5L, null))
      .isInstanceOf(BusinessException.class)
      .extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
    assertThatThrownBy(() -> scoped.move(1L, 0, 5L, null))
      .isInstanceOf(BusinessException.class)
      .extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
    assertThatThrownBy(() -> scoped.delete(1L, 5L, null))
      .isInstanceOf(BusinessException.class)
      .extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
    assertThat(other.getUrl()).isEqualTo("https://plan.example.com");
    assertThat(other.getSortOrder()).isEqualTo(3);
    org.mockito.Mockito.verify(linkRepository, org.mockito.Mockito.never()).delete(any(SidebarLink.class));
  }

  // 같은 팀 링크는 수정·삭제 가능, 순서는 그 팀 목록 안에서만 다시 매김
  @Test
  void updateMoveDelete_sameTeamLink_allowed() {
    MemberRepository memberRepository = org.mockito.Mockito.mock(MemberRepository.class);
    TeamService teamService = org.mockito.Mockito.mock(TeamService.class);
    Member member = Member.create("요청자");
    when(memberRepository.findById(5L)).thenReturn(Optional.of(member));
    when(teamService.resolve(member, null)).thenReturn("운영팀");
    SidebarLink first = SidebarLink.create("위키", "https://wiki.example.com", null, null, 0, 1L, "운영팀");
    SidebarLink second = SidebarLink.create("젠킨스", "https://ci.example.com", null, null, 1, 1L, "운영팀");
    ReflectionTestUtils.setField(first, "id", 1L);
    ReflectionTestUtils.setField(second, "id", 2L);
    when(linkRepository.findById(2L)).thenReturn(Optional.of(second));
    when(linkRepository.findVisible("운영팀")).thenReturn(List.of(first, second));
    SidebarLinkService scoped = new SidebarLinkService(linkRepository, memberRepository, teamService, CIPHER);

    assertThat(scoped.update(2L, new LinkRequest("https://ci.example.com", "CI", null), 5L, null).title()).isEqualTo("CI");
    scoped.move(2L, 0, 5L, null);
    assertThat(List.of(second.getSortOrder(), first.getSortOrder())).containsExactly(0, 1);
    scoped.delete(2L, 5L, null);
    verify(linkRepository).delete(second);
  }

  // 평문으로 남은 계정 정보만 암호화하고 건수를 돌려줌
  @Test
  void encryptPlainAccountInfo_encryptsLegacyRows() {
    SidebarLink legacy = SidebarLink.create("젠킨스", "https://ci.example.com", null, "아이디 admin", 0, 1L);
    when(linkRepository.findPlainAccountInfo()).thenReturn(List.of(legacy));

    assertThat(service().encryptPlainAccountInfo()).isEqualTo(1);
    assertThat(legacy.getAccountInfo()).startsWith("v1:");
    assertThat(CIPHER.decrypt(legacy.getAccountInfo())).isEqualTo("아이디 admin");
  }

  // 아이콘을 비우면 기본 아이콘으로 돌아감, 웹 주소가 아니면 거부
  @Test
  void update_clearsIconAndRejectsNonWebUrl() {
    SidebarLink target = SidebarLink.create("위키", "https://wiki.example.com", "📘", "아이디 admin", 0, 1L);
    when(linkRepository.findById(1L)).thenReturn(Optional.of(target));

    assertThat(service().update(1L, new LinkRequest("https://wiki.example.com", "위키", null), 1L, null).icon()).isNull();
    assertThatThrownBy(() -> service().update(1L, new LinkRequest("ftp://files.example.com", "위키", null), 1L, null))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void move_reordersFromZero() {
    SidebarLink a = link(1L, 0);
    SidebarLink b = link(2L, 1);
    SidebarLink c = link(3L, 2);
    when(linkRepository.findById(3L)).thenReturn(Optional.of(c));
    when(linkRepository.findVisible(null)).thenReturn(List.of(a, b, c));

    service().move(3L, 0, 1L, null);

    assertThat(List.of(c.getSortOrder(), a.getSortOrder(), b.getSortOrder())).containsExactly(0, 1, 2);
  }

  @Test
  void delete_unknownId_throwsNotFound() {
    when(linkRepository.findById(99L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service().delete(99L, 1L, null))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }
}
