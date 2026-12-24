package dev.jkchappy.portal.annualleave;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.annualleave.dto.AnnualLeaveBalanceRequest;
import dev.jkchappy.portal.annualleave.dto.AnnualLeaveSummaryResponse;
import dev.jkchappy.portal.annualleave.dto.WeeklyLeaveUsage;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.workstatus.HalfDayPeriod;
import dev.jkchappy.portal.workstatus.WorkStatus;
import dev.jkchappy.portal.workstatus.WorkStatusRepository;
import dev.jkchappy.portal.workstatus.WorkStatusType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class AnnualLeaveServiceTest {

  @Mock
  private AnnualLeaveBalanceRepository balanceRepository;

  @Mock
  private WorkStatusRepository workStatusRepository;

  @Mock
  private MemberRepository memberRepository;

  @Mock
  private MemberService memberService;

  @Mock
  private ApplicationEventPublisher events;

  private AnnualLeaveService service() {
    return new AnnualLeaveService(balanceRepository, workStatusRepository, memberRepository,
      memberService, events, new dev.jkchappy.portal.member.TeamService("개발팀,운영팀"));
  }

  private Member member(long id, String name) {
    Member member = Member.create(name);
    ReflectionTestUtils.setField(member, "id", id);
    return member;
  }

  private WorkStatus status(long memberId, WorkStatusType type, LocalDate start, LocalDate end) {
    HalfDayPeriod period = type == WorkStatusType.HALF_DAY || type == WorkStatusType.QUARTER_DAY
      ? HalfDayPeriod.AM : null;
    return WorkStatus.create(memberId, type, start, end, period, null, null, null, null, memberId);
  }

  @Test
  void findByYear_calculatesLeaveHalfDayAndQuarterDay() {
    Member member = member(1L, "홍길동");
    AnnualLeaveBalance balance = AnnualLeaveBalance.create(1L, 2026,
      new BigDecimal("15"), new BigDecimal("1"));
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(member));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L))).thenReturn(List.of(balance));
    when(workStatusRepository.findLeaveOverlapping(List.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      status(1L, WorkStatusType.LEAVE, LocalDate.of(2026, 11, 6), LocalDate.of(2026, 11, 9)),
      status(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 10), LocalDate.of(2026, 11, 10)),
      status(1L, WorkStatusType.QUARTER_DAY, LocalDate.of(2026, 11, 11), LocalDate.of(2026, 11, 11))));

    AnnualLeaveSummaryResponse result = service().findByYear(2026).getFirst();

    assertThat(result.totalDays()).isEqualByComparingTo("16");
    assertThat(result.usedDays()).isEqualByComparingTo("2.75");
    assertThat(result.remainingDays()).isEqualByComparingTo("13.25");
  }

  // 공가는 날짜 메모에는 나오지만 사용 일수·합계·잔여에 넣지 않음 (그 주만 공가면 0으로 보임)
  @Test
  void findByYear_officialLeave_isNotCounted() {
    Member member = member(1L, "홍길동");
    AnnualLeaveBalance balance = AnnualLeaveBalance.create(1L, 2026, new BigDecimal("15"), BigDecimal.ZERO);
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(member));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L))).thenReturn(List.of(balance));
    WorkStatus halfOfficial = WorkStatus.create(1L, WorkStatusType.OFFICIAL_LEAVE, LocalDate.of(2026, 10, 30),
      LocalDate.of(2026, 10, 30), HalfDayPeriod.AM, null, null, null, "민방위", 1L);
    when(workStatusRepository.findLeaveOverlapping(List.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      status(1L, WorkStatusType.OFFICIAL_LEAVE, LocalDate.of(2026, 1, 16), LocalDate.of(2026, 1, 16)),
      halfOfficial,
      status(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 10, 30), LocalDate.of(2026, 10, 30))));

    AnnualLeaveSummaryResponse result = service().findByYear(2026).getFirst();

    assertThat(result.usedDays()).isEqualByComparingTo("0.5");
    assertThat(result.remainingDays()).isEqualByComparingTo("14.5");
    // 공가만 쓴 주는 사용 0일로 보이고 메모에 날짜가 남음
    WeeklyLeaveUsage january = result.weeklyUsages().getFirst();
    assertThat(january.days()).isEqualByComparingTo("0");
    assertThat(january.dates()).containsExactly(
      new dev.jkchappy.portal.annualleave.dto.LeaveUsageDay(LocalDate.of(2026, 1, 16), "공가", BigDecimal.ZERO));
    assertThat(result.weeklyUsages().getLast().dates()).extracting(d -> d.label())
      .containsExactlyInAnyOrder("오전 공가(민방위)", "오전 반차");
  }

  // 기타(예: 생일반차)는 0일로 보고 메모에는 기타(내용)으로 표시
  @Test
  void findByYear_other_isNotCountedAndShowsContent() {
    Member member = member(1L, "홍길동");
    AnnualLeaveBalance balance = AnnualLeaveBalance.create(1L, 2026, new BigDecimal("15"), BigDecimal.ZERO);
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(member));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L))).thenReturn(List.of(balance));
    WorkStatus birthday = WorkStatus.create(1L, WorkStatusType.OTHER, LocalDate.of(2026, 10, 30),
      LocalDate.of(2026, 10, 30), null, null, null, null, "생일반차", 1L);
    when(workStatusRepository.findLeaveOverlapping(List.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      birthday,
      status(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 10, 30), LocalDate.of(2026, 10, 30))));

    AnnualLeaveSummaryResponse result = service().findByYear(2026).getFirst();

    assertThat(result.usedDays()).isEqualByComparingTo("0.5");
    assertThat(result.remainingDays()).isEqualByComparingTo("14.5");
    assertThat(result.weeklyUsages().getFirst().dates()).extracting(d -> d.label())
      .containsExactlyInAnyOrder("기타(생일반차)", "오전 반차");
  }

  // 11/6(금)~11/9(월) 연차는 주가 갈려 1주 1일, 2주 1일로 나뉨 (주말 제외)
  @Test
  void findByYear_splitsUsageByCalendarWeek() {
    Member member = member(1L, "홍길동");
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(member));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L))).thenReturn(List.of());
    when(workStatusRepository.findLeaveOverlapping(List.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      status(1L, WorkStatusType.LEAVE, LocalDate.of(2026, 11, 6), LocalDate.of(2026, 11, 9)),
      status(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 10), LocalDate.of(2026, 11, 10)),
      status(1L, WorkStatusType.QUARTER_DAY, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 1))));

    AnnualLeaveSummaryResponse result = service().findByYear(2026).getFirst();

    assertThat(result.weeklyUsages()).extracting(WeeklyLeaveUsage::month, WeeklyLeaveUsage::week)
      .containsExactly(
        org.assertj.core.groups.Tuple.tuple(10, 1),
        org.assertj.core.groups.Tuple.tuple(11, 1),
        org.assertj.core.groups.Tuple.tuple(11, 2));
    assertThat(result.weeklyUsages()).extracting(WeeklyLeaveUsage::days)
      .usingElementComparator(BigDecimal::compareTo)
      .containsExactly(new BigDecimal("0.25"), BigDecimal.ONE, new BigDecimal("1.5"));
    assertThat(result.usedDays()).isEqualByComparingTo("2.75");
  }

  // 칸 메모용으로 그 주에 연차를 쓴 날짜와 종류를 날짜순으로 내려줌 (주말 제외)
  @Test
  void findByYear_listsLeaveDatesOfEachWeek() {
    Member member = member(1L, "홍길동");
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(member));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L))).thenReturn(List.of());
    when(workStatusRepository.findLeaveOverlapping(List.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      status(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 13), LocalDate.of(2026, 11, 13)),
      status(1L, WorkStatusType.LEAVE, LocalDate.of(2026, 11, 6), LocalDate.of(2026, 11, 10))));

    AnnualLeaveSummaryResponse result = service().findByYear(2026).getFirst();

    assertThat(result.weeklyUsages().get(0).dates())
      .containsExactly(new dev.jkchappy.portal.annualleave.dto.LeaveUsageDay(LocalDate.of(2026, 11, 6), "연차", BigDecimal.ONE));
    assertThat(result.weeklyUsages().get(1).dates()).containsExactly(
      new dev.jkchappy.portal.annualleave.dto.LeaveUsageDay(LocalDate.of(2026, 11, 9), "연차", BigDecimal.ONE),
      new dev.jkchappy.portal.annualleave.dto.LeaveUsageDay(LocalDate.of(2026, 11, 10), "연차", BigDecimal.ONE),
      new dev.jkchappy.portal.annualleave.dto.LeaveUsageDay(LocalDate.of(2026, 11, 13), "오전 반차", new BigDecimal("0.5")));
  }

  // 연도를 걸친 연차는 해당 연도 날짜만 집계
  @Test
  void findByYear_leaveAcrossYearBoundary_countsOnlyThisYear() {
    Member member = member(1L, "홍길동");
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(member));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L))).thenReturn(List.of());
    when(workStatusRepository.findLeaveOverlapping(List.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      status(1L, WorkStatusType.LEAVE, LocalDate.of(2025, 12, 30), LocalDate.of(2026, 1, 2))));

    AnnualLeaveSummaryResponse result = service().findByYear(2026).getFirst();

    assertThat(result.usedDays()).isEqualByComparingTo("2");
    assertThat(result.weeklyUsages()).hasSize(1);
    assertThat(result.weeklyUsages().getFirst().month()).isEqualTo(1);
    assertThat(result.weeklyUsages().getFirst().week()).isEqualTo(1);
  }

  @Test
  void update_createsBalanceAndReturnsCurrentUsage() {
    Member member = member(1L, "홍길동");
    when(memberService.getActiveMember(9L)).thenReturn(member(9L, "관리자"));
    when(memberRepository.findById(1L)).thenReturn(Optional.of(member));
    when(balanceRepository.findByMemberIdAndYear(1L, 2026)).thenReturn(Optional.empty());
    when(balanceRepository.save(any(AnnualLeaveBalance.class)))
      .thenAnswer(invocation -> invocation.getArgument(0));
    when(workStatusRepository.findLeaveOverlapping(java.util.Set.of(1L), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).thenReturn(List.of(
      status(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 1))));

    AnnualLeaveSummaryResponse result = service().update(1L, 2026,
      new AnnualLeaveBalanceRequest(new BigDecimal("15"), new BigDecimal("2")), 9L);

    assertThat(result.confirmedDays()).isEqualByComparingTo("15");
    assertThat(result.carriedDays()).isEqualByComparingTo("2");
    assertThat(result.usedDays()).isEqualByComparingTo("0.5");
    assertThat(result.remainingDays()).isEqualByComparingTo("16.5");
  }

  @Test
  void findByYear_inactiveOrDeletedMember_isReadOnly() {
    Member active = member(1L, "재직자");
    Member left = member(2L, "퇴사자");
    left.markDeleted(LocalDate.of(2026, 6, 30));
    when(memberRepository.findVisibleInYear(LocalDate.of(2026, 1, 1))).thenReturn(List.of(active, left));
    when(balanceRepository.findByYearAndMemberIdIn(2026, List.of(1L, 2L))).thenReturn(List.of());

    List<AnnualLeaveSummaryResponse> result = service().findByYear(2026);

    assertThat(result).extracting(AnnualLeaveSummaryResponse::memberName).containsExactly("재직자", "퇴사자");
    assertThat(result).extracting(AnnualLeaveSummaryResponse::editable).containsExactly(true, false);
  }

  // 연차 표는 볼 팀의 팀원만 (일반 팀원은 자기 팀, 팀이 없으면 빈 표)
  @Test
  void findByYear_withTeam_showsOnlyThatTeam() {
    Member me = member(1L, "운영 담당");
    me.changeTeam("운영팀");
    Member noTeam = member(2L, "팀 없음");
    when(memberService.getActiveMember(1L)).thenReturn(me);
    when(memberService.getActiveMember(2L)).thenReturn(noTeam);
    when(memberRepository.findVisibleInYearAndTeam(LocalDate.of(2026, 1, 1), "운영팀")).thenReturn(List.of(me));

    // 일반 팀원은 다른 팀을 골라도 자기 팀
    assertThat(service().findByYear(2026, 1L, "개발팀")).extracting(AnnualLeaveSummaryResponse::memberName)
      .containsExactly("운영 담당");
    assertThat(service().findByYear(2026, 2L, null)).isEmpty();
  }

  private Member teamMember(long id, String team, boolean admin) {
    Member member = member(id, "팀원" + id);
    ReflectionTestUtils.setField(member, "team", team);
    ReflectionTestUtils.setField(member, "admin", admin);
    return member;
  }

  // 관리자가 어느 팀을 보고 있든 대상자 기준으로 집계하고 출장·외근은 차감하지 않음
  @Test
  void findByMember_adminReadsOtherTeamMember() {
    when(memberService.getActiveMember(1L)).thenReturn(teamMember(1L, "개발팀", true));
    when(memberRepository.findById(2L)).thenReturn(Optional.of(teamMember(2L, "운영팀", false)));
    when(balanceRepository.findByMemberIdAndYear(2L, 2026)).thenReturn(Optional.of(
      AnnualLeaveBalance.create(2L, 2026, new BigDecimal("15"), BigDecimal.ONE)));
    when(workStatusRepository.findMemberOverlapping(2L, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31)))
      .thenReturn(List.of(
        status(2L, WorkStatusType.LEAVE, LocalDate.of(2026, 11, 6), LocalDate.of(2026, 11, 9)),
        status(2L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 10), LocalDate.of(2026, 11, 10)),
        status(2L, WorkStatusType.BUSINESS_TRIP, LocalDate.of(2026, 11, 11), LocalDate.of(2026, 11, 12)),
        status(2L, WorkStatusType.OUTSIDE_WORK, LocalDate.of(2026, 11, 13), LocalDate.of(2026, 11, 13))));

    AnnualLeaveSummaryResponse result = service().findByMember(2L, 2026, 1L);

    assertThat(result.memberId()).isEqualTo(2L);
    assertThat(result.usedDays()).isEqualByComparingTo("2.5");
    assertThat(result.remainingDays()).isEqualByComparingTo("13.5");
  }

  // 소속 팀이 없어도 본인 연차는 조회
  @Test
  void findByMember_selfWithoutTeam_isAllowed() {
    Member self = teamMember(1L, null, false);
    when(memberService.getActiveMember(1L)).thenReturn(self);
    when(memberRepository.findById(1L)).thenReturn(Optional.of(self));

    assertThat(service().findByMember(1L, 2026, 1L).memberId()).isEqualTo(1L);
  }

  @Test
  void findByMember_otherTeamByRegularMember_isForbidden() {
    when(memberService.getActiveMember(1L)).thenReturn(teamMember(1L, "개발팀", false));
    when(memberRepository.findById(2L)).thenReturn(Optional.of(teamMember(2L, "운영팀", false)));

    org.assertj.core.api.Assertions.assertThatThrownBy(() -> service().findByMember(2L, 2026, 1L))
      .isInstanceOfSatisfying(dev.jkchappy.portal.common.BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(dev.jkchappy.portal.common.ErrorCode.FORBIDDEN));
  }
}
