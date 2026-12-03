package dev.jkchappy.portal.workstatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.workstatus.dto.WorkStatusRequest;
import dev.jkchappy.portal.workstatus.dto.WorkStatusResponse;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import dev.jkchappy.portal.live.LiveUpdateEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class WorkStatusServiceTest {

  @Mock
  private WorkStatusRepository workStatusRepository;

  @Mock
  private MemberRepository memberRepository;

  @Mock
  private MemberService memberService;

  @Mock
  private ApplicationEventPublisher events;

  private WorkStatusService service() {
    return new WorkStatusService(workStatusRepository, memberRepository, memberService,
      new WorkStatusValidator(), events);
  }

  private static WorkStatus entry(long id, long memberId, WorkStatusType type) {
    boolean outside = type == WorkStatusType.OUTSIDE_WORK;
    WorkStatus w = WorkStatus.create(memberId, type, LocalDate.of(2026, 11, 2),
      LocalDate.of(2026, 11, 2), null, outside ? LocalTime.of(9, 0) : null,
      outside ? LocalTime.of(10, 0) : null, outside ? "장소" : null, null, 1L);
    ReflectionTestUtils.setField(w, "id", id);
    return w;
  }

  @Test
  void findByMonth_sortsByTypeThenName() {
    when(workStatusRepository.findOverlapping(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30)))
      .thenReturn(List.of(entry(1, 1, WorkStatusType.OUTSIDE_WORK), entry(2, 2, WorkStatusType.LEAVE),
        entry(3, 3, WorkStatusType.LEAVE)));
    when(memberService.findNamesByIds(any())).thenReturn(Map.of(1L, "김", 2L, "이", 3L, "김"));

    List<WorkStatusResponse> result = service().findByMonth(YearMonth.of(2026, 11));

    assertThat(result).extracting(WorkStatusResponse::id).containsExactly(3L, 2L, 1L);
    assertThat(result.get(2).type()).isEqualTo(WorkStatusType.OUTSIDE_WORK);
  }

  @Test
  void findByMonth_showsInactiveMemberName() {
    when(workStatusRepository.findOverlapping(any(), any()))
      .thenReturn(List.of(entry(1, 9, WorkStatusType.LEAVE)));
    when(memberService.findNamesByIds(any())).thenReturn(Map.of(9L, "퇴사자"));

    List<WorkStatusResponse> result = service().findByMonth(YearMonth.of(2026, 11));

    assertThat(result.get(0).memberName()).isEqualTo("퇴사자");
    assertThat(result.get(0).label()).isEqualTo("퇴사자 연차");
  }

  @Test
  void create_clearsUnusedFields() {
    Member member = Member.create("홍길동");
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(member));
    when(workStatusRepository.save(any(WorkStatus.class))).thenAnswer(inv -> inv.getArgument(0));

    WorkStatusResponse response = service().create(new WorkStatusRequest(1L, WorkStatusType.LEAVE,
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), HalfDayPeriod.AM, LocalTime.of(9, 0),
      LocalTime.of(10, 0), "장소", "내용"), 1L);

    assertThat(response.place()).isNull();
    assertThat(response.content()).isNull();
    assertThat(response.halfDayPeriod()).isNull();
    assertThat(response.startTime()).isNull();
    assertThat(response.endTime()).isNull();
  }

  // 공가는 내용(사유)을 선택으로 저장하고 앞뒤 공백을 지움, 빈 내용은 저장하지 않음
  @Test
  void create_officialLeave_keepsOptionalContent() {
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    when(workStatusRepository.save(any(WorkStatus.class))).thenAnswer(inv -> inv.getArgument(0));

    WorkStatusResponse withContent = service().create(new WorkStatusRequest(1L, WorkStatusType.OFFICIAL_LEAVE,
      LocalDate.of(2026, 9, 7), LocalDate.of(2026, 9, 10), null, null, null, null, " 예비군 "), 1L);
    WorkStatusResponse blank = service().create(new WorkStatusRequest(1L, WorkStatusType.OFFICIAL_LEAVE,
      LocalDate.of(2026, 9, 7), LocalDate.of(2026, 9, 7), null, null, null, null, "  "), 1L);

    assertThat(withContent.content()).isEqualTo("예비군");
    assertThat(withContent.label()).isEqualTo("홍길동 공가(예비군)");
    assertThat(blank.content()).isNull();
  }

  @Test
  void create_quarterDay_keepsPeriodAndClearsTimes() {
    Member member = Member.create("홍길동");
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(member));
    when(workStatusRepository.save(any(WorkStatus.class))).thenAnswer(inv -> inv.getArgument(0));

    WorkStatusResponse response = service().create(new WorkStatusRequest(1L,
      WorkStatusType.QUARTER_DAY, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2),
      HalfDayPeriod.PM, LocalTime.of(16, 0), LocalTime.of(18, 0), null, null), 1L);

    assertThat(response.halfDayPeriod()).isEqualTo(HalfDayPeriod.PM);
    assertThat(response.startTime()).isNull();
    assertThat(response.endTime()).isNull();
  }

  @Test
  void create_inactiveTargetMember_throwsInvalidInput() {
    Member inactive = Member.create("비활성");
    inactive.deactivate();
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(inactive));

    assertThatThrownBy(() -> service().create(new WorkStatusRequest(1L, WorkStatusType.LEAVE,
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), null, null, null, null, null), 1L))
      .isInstanceOfSatisfying(BusinessException.class, e -> {
        assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT);
        assertThat(e.getMessage()).isEqualTo("비활성 팀원에게는 등록할 수 없습니다");
      });
  }

  @Test
  void update_unknownId_throwsNotFound() {
    when(workStatusRepository.findById(99L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service().update(99L, new WorkStatusRequest(1L, WorkStatusType.LEAVE,
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), null, null, null, null, null), 1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  @Test
  void create_publishesLiveUpdate() {
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    when(workStatusRepository.save(any(WorkStatus.class))).thenAnswer(inv -> inv.getArgument(0));

    service().create(new WorkStatusRequest(1L, WorkStatusType.LEAVE,
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), null, null, null, null, null), 1L);

    verify(events).publishEvent(new LiveUpdateEvent(LiveUpdateEvent.WORK_STATUS));
    // 팀장 이상에게 남길 변경 알림 (바꾼 사람과 표기)
    verify(events).publishEvent(new WorkStatusChangedEvent(WorkStatusAction.CREATED, 1L, "홍길동 연차",
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2)));
  }

  private static Member admin() {
    Member admin = Member.create("관리자");
    admin.grantAdmin();
    return admin;
  }

  private static WorkStatusRequest leaveFor(long memberId) {
    return new WorkStatusRequest(memberId, WorkStatusType.LEAVE,
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), null, null, null, null, null);
  }

  private static void assertForbidden(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
    assertThatThrownBy(call).isInstanceOfSatisfying(BusinessException.class,
      e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
  }

  // 일반 팀원은 다른 팀원 근무 상황을 등록·수정·삭제할 수 없음
  @Test
  void member_cannotManageOthers() {
    when(memberRepository.findById(2L)).thenReturn(Optional.of(Member.create("팀원")));
    when(workStatusRepository.findById(5L)).thenReturn(Optional.of(entry(5, 1, WorkStatusType.LEAVE)));

    assertForbidden(() -> service().create(leaveFor(1L), 2L));
    assertForbidden(() -> service().update(5L, leaveFor(1L), 2L));
    assertForbidden(() -> service().delete(5L, 2L));
    verify(workStatusRepository, never()).save(any(WorkStatus.class));
    verify(workStatusRepository, never()).delete(any(WorkStatus.class));
  }

  // 본인 기록을 다른 팀원 기록으로 옮기는 것도 막음
  @Test
  void member_cannotMoveOwnEntryToOthers() {
    when(workStatusRepository.findById(5L)).thenReturn(Optional.of(entry(5, 2, WorkStatusType.LEAVE)));
    when(memberRepository.findById(2L)).thenReturn(Optional.of(Member.create("팀원")));

    assertForbidden(() -> service().update(5L, leaveFor(1L), 2L));
  }

  // 개발자 권한은 다른 팀원 근무 상황도 등록 가능
  @Test
  void developer_canCreateForOthers() {
    Member developer = Member.create("개발자");
    developer.grantDeveloper();
    when(memberRepository.findById(3L)).thenReturn(Optional.of(developer));
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    when(workStatusRepository.save(any(WorkStatus.class))).thenAnswer(inv -> inv.getArgument(0));

    assertThat(service().create(leaveFor(1L), 3L).memberName()).isEqualTo("홍길동");
  }

  @Test
  void delete_publishesLiveUpdate() {
    when(memberRepository.findById(7L)).thenReturn(Optional.of(admin()));
    when(workStatusRepository.findById(5L)).thenReturn(Optional.of(entry(5, 2, WorkStatusType.LEAVE)));
    when(memberService.findNamesByIds(any())).thenReturn(Map.of(2L, "이순신"));

    service().delete(5L, 7L);

    verify(workStatusRepository).delete(any(WorkStatus.class));
    verify(events).publishEvent(new LiveUpdateEvent(LiveUpdateEvent.WORK_STATUS));
    verify(events).publishEvent(new WorkStatusChangedEvent(WorkStatusAction.DELETED, 7L, "이순신 연차",
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2)));
  }

  @Test
  void delete_unknownId_throwsNotFound() {
    when(workStatusRepository.findById(99L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service().delete(99L, 1L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    verify(events, never()).publishEvent(any(Object.class));
  }

  @Test
  void update_publishesNoticeWithNewLabel() {
    WorkStatus ws = entry(3, 1, WorkStatusType.LEAVE);
    when(workStatusRepository.findById(3L)).thenReturn(Optional.of(ws));
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    when(memberRepository.findById(4L)).thenReturn(Optional.of(admin()));

    service().update(3L, new WorkStatusRequest(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 3),
      LocalDate.of(2026, 11, 3), HalfDayPeriod.PM, null, null, null, null), 4L);

    verify(events).publishEvent(new WorkStatusChangedEvent(WorkStatusAction.UPDATED, 4L, "홍길동 반차(오후)",
      LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 3)));
  }

  // 같은 팀원 그 기간에 이미 있는 근무 상황
  private void existing(WorkStatus... items) {
    when(workStatusRepository.findMemberOverlapping(any(), any(), any())).thenReturn(List.of(items));
  }

  private static WorkStatus halfDay(long id, WorkStatusType type, HalfDayPeriod period) {
    WorkStatus w = WorkStatus.create(1L, type, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), period,
      null, null, null, null, 1L);
    ReflectionTestUtils.setField(w, "id", id);
    return w;
  }

  private static WorkStatusRequest request(WorkStatusType type, HalfDayPeriod period, String content) {
    return new WorkStatusRequest(1L, type, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), period,
      null, null, null, content);
  }

  private void assertRejected(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String message) {
    assertThatThrownBy(call).isInstanceOfSatisfying(BusinessException.class, e -> {
      assertThat(e.getErrorCode()).isEqualTo(ErrorCode.WORK_STATUS_DUPLICATED);
      assertThat(e.getMessage()).isEqualTo(message);
    });
  }

  private static WorkStatus leave(long id, int startDay, int endDay) {
    WorkStatus w = WorkStatus.create(1L, WorkStatusType.LEAVE, LocalDate.of(2026, 11, startDay),
      LocalDate.of(2026, 11, endDay), null, null, null, null, null, 1L);
    ReflectionTestUtils.setField(w, "id", id);
    return w;
  }

  private static WorkStatusRequest leaveRange(int startDay, int endDay) {
    return new WorkStatusRequest(1L, WorkStatusType.LEAVE, LocalDate.of(2026, 11, startDay),
      LocalDate.of(2026, 11, endDay), null, null, null, null, null);
  }

  // 겹치는 연차를 넣으면 막지 않고 기존 연차와 합침 (겹친 날은 한 번만 남아 잔여 연차가 두 번 빠지지 않음)
  @Test
  void create_overlappingLeave_mergesIntoExistingWithoutNewRow() {
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    WorkStatus first = leave(5, 3, 5);
    WorkStatus second = leave(6, 9, 10);
    existing(first, second);

    WorkStatusResponse response = service().create(leaveRange(5, 9), 1L);

    assertThat(first.getStartDate()).isEqualTo(LocalDate.of(2026, 11, 3));
    assertThat(first.getEndDate()).isEqualTo(LocalDate.of(2026, 11, 10));
    assertThat(response.id()).isEqualTo(5L);
    verify(workStatusRepository).deleteAll(List.of(second));
    verify(workStatusRepository, never()).save(any(WorkStatus.class));
  }

  // 수정으로 기간을 늘려 다른 연차와 겹치면 그 연차를 흡수
  @Test
  void update_overlappingLeave_absorbsOther() {
    WorkStatus self = leave(3, 2, 2);
    WorkStatus other = leave(4, 4, 6);
    when(workStatusRepository.findById(3L)).thenReturn(Optional.of(self));
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    existing(self, other);

    service().update(3L, leaveRange(2, 5), 1L);

    assertThat(self.getEndDate()).isEqualTo(LocalDate.of(2026, 11, 6));
    verify(workStatusRepository).deleteAll(List.of(other));
  }

  // 3일 연차 중 가운데 하루를 반차로 바꾸면 앞뒤 날짜 연차는 남음
  @Test
  void update_oneDayOfRangeToHalfDay_keepsOtherDays() {
    WorkStatus self = leave(3, 2, 4);
    when(workStatusRepository.findById(3L)).thenReturn(Optional.of(self));
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    existing(self);
    org.mockito.ArgumentCaptor<WorkStatus> saved = org.mockito.ArgumentCaptor.forClass(WorkStatus.class);

    service().update(3L, new WorkStatusRequest(1L, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 3),
      LocalDate.of(2026, 11, 3), HalfDayPeriod.AM, null, null, null, null), 1L);

    assertThat(self.getType()).isEqualTo(WorkStatusType.HALF_DAY);
    assertThat(self.getStartDate()).isEqualTo(LocalDate.of(2026, 11, 3));
    verify(workStatusRepository, org.mockito.Mockito.times(2)).save(saved.capture());
    assertThat(saved.getAllValues()).extracting(WorkStatus::getType, WorkStatus::getStartDate, WorkStatus::getEndDate)
      .containsExactly(
        org.assertj.core.groups.Tuple.tuple(WorkStatusType.LEAVE, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2)),
        org.assertj.core.groups.Tuple.tuple(WorkStatusType.LEAVE, LocalDate.of(2026, 11, 4), LocalDate.of(2026, 11, 4)));
  }

  // 반반차가 있는 날에 연차를 등록하면 막지 않고 그 반반차를 연차로 바꿈
  @Test
  void create_leaveOnQuarterDay_turnsItIntoLeave() {
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    WorkStatus quarter = halfDay(5, WorkStatusType.QUARTER_DAY, HalfDayPeriod.AM);
    existing(quarter);

    WorkStatusResponse response = service().create(leaveFor(1L), 1L);

    assertThat(response.id()).isEqualTo(5L);
    assertThat(quarter.getType()).isEqualTo(WorkStatusType.LEAVE);
    assertThat(quarter.getHalfDayPeriod()).isNull();
    verify(workStatusRepository, never()).save(any(WorkStatus.class));
  }

  // 반차(오전)가 있는 날 반반차(오전)·기타는? 반반차(오전)는 막고, 기타는 반나절 휴무와 함께 가능
  @Test
  void create_halfDayAm_blocksSameHalfButAllowsOtherHalfAndOther() {
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    when(workStatusRepository.save(any(WorkStatus.class))).thenAnswer(inv -> inv.getArgument(0));
    existing(halfDay(5, WorkStatusType.HALF_DAY, HalfDayPeriod.AM));

    assertRejected(() -> service().create(request(WorkStatusType.QUARTER_DAY, HalfDayPeriod.AM, null), 1L),
      "같은 날짜에 이미 반차(오전)이 등록되어 있습니다.");
    service().create(request(WorkStatusType.QUARTER_DAY, HalfDayPeriod.PM, null), 1L);
    service().create(request(WorkStatusType.OTHER, null, "생일반차"), 1L);
    verify(workStatusRepository, org.mockito.Mockito.times(2)).save(any(WorkStatus.class));
  }

  // 연차인 날에는 기타·외근도 막음
  @Test
  void create_otherOnLeaveDay_throwsConflict() {
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    existing(entry(5, 1, WorkStatusType.LEAVE));

    assertRejected(() -> service().create(request(WorkStatusType.OTHER, null, "생일반차"), 1L),
      "같은 날짜에 이미 연차가 등록되어 있습니다.");
  }

  // 수정할 때는 자기 자신과는 겹침으로 보지 않음
  @Test
  void update_ignoresItself() {
    WorkStatus self = entry(3, 1, WorkStatusType.LEAVE);
    when(workStatusRepository.findById(3L)).thenReturn(Optional.of(self));
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    existing(self);

    service().update(3L, leaveFor(1L), 1L);

    verify(workStatusRepository).findMemberOverlapping(1L, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2));
  }

  // 연차가 아닌 항목을 다른 휴무가 있는 날로 옮기면 막음
  @Test
  void update_intoConflict_throwsConflict() {
    when(workStatusRepository.findById(3L)).thenReturn(Optional.of(entry(3, 1, WorkStatusType.OUTSIDE_WORK)));
    when(memberRepository.findForUpdateById(1L)).thenReturn(Optional.of(Member.create("홍길동")));
    existing(entry(3, 1, WorkStatusType.OUTSIDE_WORK), halfDay(4, WorkStatusType.OFFICIAL_LEAVE, null));

    assertRejected(() -> service().update(3L, request(WorkStatusType.OTHER, null, "생일반차"), 1L),
      "같은 날짜에 이미 공가가 등록되어 있습니다.");
    verify(events, never()).publishEvent(any(Object.class));
  }
}
