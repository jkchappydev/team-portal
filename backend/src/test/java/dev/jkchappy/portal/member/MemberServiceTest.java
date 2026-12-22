package dev.jkchappy.portal.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.account.AccountRepository;
import dev.jkchappy.portal.member.dto.MemberCreateRequest;
import dev.jkchappy.portal.member.dto.MemberResponse;
import dev.jkchappy.portal.member.dto.MemberUpdateRequest;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class MemberServiceTest {

  @Mock
  private MemberRepository memberRepository;

  @Mock
  private AccountRepository accountRepository;

  // 개발팀에만 하위 팀이 있는 설정
  @Spy
  private TeamService teamService = new TeamService("개발팀,문화콘텐츠기획부", "개발팀=문화플랫폼사업팀|Ebook개발사업팀");

  @InjectMocks
  private MemberService memberService;

  @Test
  void create_trimsName() {
    when(memberRepository.save(any(Member.class))).thenAnswer(inv -> inv.getArgument(0));

    MemberResponse response = memberService.create(new MemberCreateRequest(" 홍길동 "));

    assertThat(response.name()).isEqualTo("홍길동");
    assertThat(response.active()).isTrue();
  }

  @Test
  void getActiveMember_inactive_throwsUserNotSelected() {
    Member inactive = Member.create("비활성");
    inactive.deactivate();
    when(memberRepository.findById(1L)).thenReturn(Optional.of(inactive));

    assertThatThrownBy(() -> memberService.getActiveMember(1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.MEMBER_INACTIVE));
  }

  @Test
  void getActiveMember_missing_throwsUserNotSelected() {
    when(memberRepository.findById(9L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> memberService.getActiveMember(9L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.MEMBER_INACTIVE));
  }

  @Test
  void update_unknownId_throwsNotFound() {
    when(memberRepository.findById(9L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> memberService.update(9L, new MemberUpdateRequest("x", null)))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  @Test
  void update_deactivatesAndRenames() {
    Member member = Member.create("원래");
    when(memberRepository.findById(1L)).thenReturn(Optional.of(member));

    MemberResponse response = memberService.update(1L, new MemberUpdateRequest(" 새이름 ", false));

    assertThat(response.name()).isEqualTo("새이름");
    assertThat(response.active()).isFalse();
  }

  @Test
  void updateCannotDeactivateLastActiveAdmin() {
    Member admin = Member.create("관리자");
    admin.grantAdmin();
    when(memberRepository.findById(1L)).thenReturn(Optional.of(admin));
    when(memberRepository.lockActiveAdmins()).thenReturn(List.of(admin));
    assertThatThrownBy(() -> memberService.update(1L, new MemberUpdateRequest(null, false)))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.LAST_ADMIN));
    assertThat(admin.isActive()).isTrue();
  }

  @Test
  void movePersistsSharedOrder() {
    Member first = Member.create("가");
    Member second = Member.create("나");
    ReflectionTestUtils.setField(first, "id", 1L);
    ReflectionTestUtils.setField(second, "id", 2L);
    when(memberRepository.lockAllForOrder()).thenReturn(List.of(first, second));
    memberService.move(2L, 1L);
    assertThat(first.getSortOrder()).isEqualTo(1L);
    assertThat(second.getSortOrder()).isZero();
  }

  @Test
  void moveBy_memberReordersOwnTeam() {
    Member actor = teamMember(1L, "개발부");
    Member mate = teamMember(2L, "개발부");
    when(memberRepository.lockAllForOrder()).thenReturn(List.of(actor, mate));

    memberService.moveBy(1L, 2L, 1L);

    assertThat(mate.getSortOrder()).isZero();
    assertThat(actor.getSortOrder()).isEqualTo(1L);
  }

  @Test
  void moveBy_memberCannotTouchOtherTeam() {
    teamMember(1L, "개발부");
    teamMember(2L, "개발부");
    teamMember(3L, "기획부");

    // 다른 팀 사람을 옮기거나, 다른 팀 사람 앞으로 옮기는 것 모두 거절
    for (Long[] move : new Long[][] {{3L, 1L}, {2L, 3L}}) {
      assertThatThrownBy(() -> memberService.moveBy(1L, move[0], move[1]))
        .isInstanceOfSatisfying(BusinessException.class,
          e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }
    verify(memberRepository, never()).lockAllForOrder();
  }

  @Test
  void moveBy_adminReordersAnyTeam() {
    Member admin = teamMember(1L, "개발부");
    admin.grantAdmin();
    Member other = teamMember(3L, "기획부");
    when(memberRepository.lockAllForOrder()).thenReturn(List.of(admin, other));

    memberService.moveBy(1L, 3L, 1L);

    assertThat(other.getSortOrder()).isZero();
  }

  private Member teamMember(Long id, String team) {
    Member member = Member.create("팀원" + id);
    ReflectionTestUtils.setField(member, "id", id);
    member.changeTeam(team);
    lenient().when(memberRepository.findById(id)).thenReturn(Optional.of(member));
    return member;
  }

  @Test
  void update_blankName_throwsInvalidInput() {
    when(memberRepository.findById(1L)).thenReturn(Optional.of(Member.create("원래")));

    assertThatThrownBy(() -> memberService.update(1L, new MemberUpdateRequest("   ", null)))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void findAll_excludesInactiveWhenFlagFalse() {
    when(memberRepository.findByActiveTrueOrderByNameAsc()).thenReturn(List.of(Member.create("가")));

    assertThat(memberService.findAll(false)).extracting(MemberResponse::name).containsExactly("가");
  }

  @Test
  void findNamesByIds_emptyInput_returnsEmptyMap() {
    assertThat(memberService.findNamesByIds(List.of())).isEmpty();
  }

  @Test
  void findNamesByIds_returnsIdToName() {
    Member m = Member.create("가");
    when(memberRepository.findAllById(List.of(1L))).thenReturn(List.of(m));

    Map<Long, String> names = memberService.findNamesByIds(List.of(1L));

    assertThat(names).containsValue("가");
  }

  // 한국 시간 2027-01-01 00:30 (UTC로는 2026-12-31)
  private MemberService serviceAt(String instant) {
    return new MemberService(memberRepository, teamService, accountRepository,
      Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
  }

  private Member saved(long id, String name) {
    Member member = Member.create(name);
    ReflectionTestUtils.setField(member, "id", id);
    return member;
  }

  @Test
  void delete_marksDeletedWithKoreanDate_andBlocksLogin() {
    Member admin = saved(1L, "관리자");
    admin.grantAdmin();
    Member target = saved(2L, "퇴사자");
    target.grantAdmin();
    when(memberRepository.lockActiveAdmins()).thenReturn(List.of(admin, target));
    when(memberRepository.findForUpdateById(2L)).thenReturn(Optional.of(target));

    serviceAt("2026-12-31T15:30:00Z").delete(2L, 1L);

    assertThat(target.getDeletedOn()).isEqualTo(LocalDate.of(2027, 1, 1));
    assertThat(target.isActive()).isFalse();
    assertThat(target.isAdmin()).isFalse();
  }

  @Test
  void delete_self_throwsInvalidInput() {
    assertThatThrownBy(() -> serviceAt("2026-11-05T00:00:00Z").delete(1L, 1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void delete_lastActiveAdmin_throwsLastAdmin() {
    Member lastAdmin = saved(2L, "관리자");
    lastAdmin.grantAdmin();
    when(memberRepository.lockActiveAdmins()).thenReturn(List.of(lastAdmin));
    when(memberRepository.findForUpdateById(2L)).thenReturn(Optional.of(lastAdmin));

    assertThatThrownBy(() -> serviceAt("2026-11-05T00:00:00Z").delete(2L, 1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.LAST_ADMIN));
    assertThat(lastAdmin.isDeleted()).isFalse();
  }

  @Test
  void delete_developer_isForbidden() {
    Member developer = saved(2L, "개발자");
    developer.grantAdmin();
    ReflectionTestUtils.setField(developer, "developer", true);
    when(memberRepository.lockActiveAdmins()).thenReturn(List.of(developer, saved(1L, "관리자")));
    when(memberRepository.findForUpdateById(2L)).thenReturn(Optional.of(developer));

    assertThatThrownBy(() -> serviceAt("2026-11-05T00:00:00Z").delete(2L, 1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    assertThat(developer.isDeleted()).isFalse();
  }

  @Test
  void delete_alreadyDeleted_throwsNotFound() {
    Member deleted = saved(2L, "퇴사자");
    deleted.markDeleted(LocalDate.of(2026, 1, 1));
    when(memberRepository.findForUpdateById(2L)).thenReturn(Optional.of(deleted));

    assertThatThrownBy(() -> serviceAt("2026-11-05T00:00:00Z").delete(2L, 1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  @Test
  void update_deletedMember_throwsNotFound() {
    Member deleted = saved(2L, "퇴사자");
    deleted.markDeleted(LocalDate.of(2026, 1, 1));
    when(memberRepository.findById(2L)).thenReturn(Optional.of(deleted));

    assertThatThrownBy(() -> memberService.update(2L, new MemberUpdateRequest(null, true, null, null)))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  @Test
  void findAll_includeInactive_excludesDeleted() {
    when(memberRepository.findByDeletedOnIsNullOrderByNameAsc()).thenReturn(List.of(saved(1L, "남은 팀원")));

    assertThat(memberService.findAll(true)).extracting(MemberResponse::name).containsExactly("남은 팀원");
  }

  @Test
  void findNamesByIds_keepsDeletedMemberName() {
    Member deleted = saved(2L, "퇴사자");
    deleted.markDeleted(LocalDate.of(2026, 1, 1));
    when(memberRepository.findAllById(List.of(2L))).thenReturn(List.of(deleted));

    assertThat(memberService.findNamesByIds(List.of(2L))).containsEntry(2L, "퇴사자");
  }

  // 끌어 놓기: 팀·소속을 바꾸고 순서도 옮김, 팀 목록에 없는 팀이나 그 팀에 없는 소속은 거절, 팀 null은 팀 미지정
  @Test
  void place_changesTeamSubTeamAndOrder() {
    Member first = saved(1L, "가");
    Member second = saved(2L, "나");
    first.changeSortOrder(0L);
    second.changeSortOrder(1L);
    when(memberRepository.findById(2L)).thenReturn(Optional.of(second));
    when(memberRepository.lockAllForOrder()).thenReturn(new java.util.ArrayList<>(List.of(first, second)));

    memberService.place(2L, "개발팀", "Ebook개발사업팀", 1L);

    assertThat(second.getTeam()).isEqualTo("개발팀");
    assertThat(second.getSubTeam()).isEqualTo("Ebook개발사업팀");
    assertThat(second.getSortOrder()).isEqualTo(0L);
    assertThat(first.getSortOrder()).isEqualTo(1L);

    assertThatThrownBy(() -> memberService.place(2L, "없는팀", null, null)).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> memberService.place(2L, "문화콘텐츠기획부", "Ebook개발사업팀", null)).isInstanceOf(BusinessException.class);
    memberService.place(2L, null, null, null);
    assertThat(second.getTeam()).isNull();
    assertThat(second.getSubTeam()).isNull();
  }

  // 하위 팀은 지금 팀의 하위 팀만, 빈 값은 없음, 팀을 바꾸면 맞지 않는 예전 하위 팀은 비움
  @Test
  void update_subTeam_onlyWithinTeam() {
    Member member = saved(3L, "팀원");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    MemberResponse saved = memberService.update(3L,
      new MemberUpdateRequest(null, null, null, null, null, null, "개발팀", " 문화플랫폼사업팀 "));
    assertThat(saved.team()).isEqualTo("개발팀");
    assertThat(saved.subTeam()).isEqualTo("문화플랫폼사업팀");

    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, null, "없는하위팀")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    assertThat(member.getSubTeam()).isEqualTo("문화플랫폼사업팀");

    // 하위 팀이 없는 팀으로 옮기면 예전 하위 팀은 비움
    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "문화콘텐츠기획부")).subTeam()).isNull();

    // 빈 값은 하위 팀 없음
    memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "개발팀", "Ebook개발사업팀"));
    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, null, "")).subTeam()).isNull();
  }

  @Test
  void update_phone_savesTrimmedAndRejectsEmpty() {
    Member member = saved(3L, "팀원");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    MemberResponse saved = memberService.update(3L, new MemberUpdateRequest(null, null, null, null, " 010-1234-5678 "));
    assertThat(saved.phone()).isEqualTo("010-1234-5678");

    // 전화번호는 필수라 비울 수 없음
    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    assertThat(member.getPhone()).isEqualTo("010-1234-5678");
  }

  @Test
  void update_phone_withLetters_throwsInvalidInput() {
    when(memberRepository.findById(3L)).thenReturn(Optional.of(saved(3L, "팀원")));

    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "010-abcd-5678")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void update_extension_savesTrimmedAndRejectsEmpty() {
    Member member = saved(3L, "팀원");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    MemberResponse saved = memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, " 386 "));
    assertThat(saved.extension()).isEqualTo("386");

    // 내선번호는 필수라 비울 수 없음
    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, "")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    assertThat(member.getExtension()).isEqualTo("386");
  }

  @Test
  void update_team_savesTrimmed_emptyMeansDepartmentDirect() {
    Member member = saved(3L, "팀원");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    MemberResponse saved = memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, " 문화콘텐츠기획부 "));
    assertThat(saved.team()).isEqualTo("문화콘텐츠기획부");
    // 팀을 보내지 않으면 그대로 둠
    assertThat(memberService.update(3L, new MemberUpdateRequest("팀원", null)).team()).isEqualTo("문화콘텐츠기획부");

    // 등록되지 않은 팀은 끌어 놓기와 같이 거부
    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "없는팀")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    assertThat(member.getTeam()).isEqualTo("문화콘텐츠기획부");
    // 빈 팀은 사업부 직속
    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, " ")).team()).isNull();
  }

  // 사업부 직속·부서 직속은 직책과 무관하게 같은 방식으로 저장하고, 직책만 바꾸면 소속은 그대로
  @Test
  void update_directAffiliation_isIndependentOfJobRank() {
    for (JobRank rank : JobRank.values()) {
      Member member = saved(3L, "팀원");
      member.changeTeam("개발팀");
      member.changeSubTeam("문화플랫폼사업팀");
      when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

      MemberResponse ranked = memberService.update(3L, new MemberUpdateRequest(null, null, null, rank));
      assertThat(ranked.jobRank()).isEqualTo(rank);
      assertThat(ranked.team()).isEqualTo("개발팀");
      assertThat(ranked.subTeam()).isEqualTo("문화플랫폼사업팀");

      MemberResponse teamDirect = memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "개발팀", ""));
      assertThat(teamDirect.team()).isEqualTo("개발팀");
      assertThat(teamDirect.subTeam()).isNull();

      MemberResponse departmentDirect = memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "", ""));
      assertThat(departmentDirect.team()).isNull();
      assertThat(departmentDirect.subTeam()).isNull();
      assertThat(departmentDirect.jobRank()).isEqualTo(rank);
    }
  }

  // 목록에서 빠진 예전 소속도 바꾸지 않고 저장하면 유지
  @Test
  void update_unlistedAffiliation_isKeptWhenUnchanged() {
    Member member = saved(3L, "팀원");
    member.changeTeam("예전부서");
    member.changeSubTeam("예전팀");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    MemberResponse saved = memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "예전부서", "예전팀"));

    assertThat(saved.team()).isEqualTo("예전부서");
    assertThat(saved.subTeam()).isEqualTo("예전팀");
  }

  // 사업부 직속에는 팀을 함께 지정할 수 없음
  @Test
  void update_subTeamWithoutTeam_throwsInvalidInput() {
    when(memberRepository.findById(3L)).thenReturn(Optional.of(saved(3L, "팀원")));

    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, null, "", "문화플랫폼사업팀")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void update_extension_withNonDigits_throwsInvalidInput() {
    when(memberRepository.findById(3L)).thenReturn(Optional.of(saved(3L, "팀원")));

    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, "12-34")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    // 내선번호는 3자리까지
    assertThatThrownBy(() -> memberService.update(3L, new MemberUpdateRequest(null, null, null, null, null, "1234")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void update_phone_digitsOnly_isHyphenated() {
    Member member = saved(3L, "팀원");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "01000000000")).phone())
      .isEqualTo("010-0000-0000");
    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "0212345678")).phone())
      .isEqualTo("02-1234-5678");
    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "0311234567")).phone())
      .isEqualTo("031-123-4567");
    assertThat(memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "010 0000-0000")).phone())
      .isEqualTo("010-0000-0000");
  }

  @Test
  void update_withoutExtension_keepsExistingExtension() {
    Member member = saved(3L, "팀원");
    member.changeExtension("1234");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    memberService.update(3L, new MemberUpdateRequest(null, null, null, null, "010-1111-2222"));

    assertThat(member.getExtension()).isEqualTo("1234");
  }

  @Test
  void update_withoutPhone_keepsExistingPhone() {
    Member member = saved(3L, "팀원");
    member.changePhone("010-1111-2222");
    when(memberRepository.findById(3L)).thenReturn(Optional.of(member));

    memberService.update(3L, new MemberUpdateRequest("새이름", null));

    assertThat(member.getPhone()).isEqualTo("010-1111-2222");
  }
}
