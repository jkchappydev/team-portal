package dev.jkchappy.portal.workstatus;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.live.LiveUpdateEvent;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.workstatus.dto.WorkStatusRequest;
import dev.jkchappy.portal.workstatus.dto.WorkStatusResponse;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class WorkStatusService {

  private final WorkStatusRepository workStatusRepository;
  private final MemberRepository memberRepository;
  private final MemberService memberService;
  private final WorkStatusValidator validator;
  private final ApplicationEventPublisher events;

  // 월과 겹치는 항목을 종류 순서, 이름 순으로 조회
  @Transactional(readOnly = true)
  public List<WorkStatusResponse> findByMonth(YearMonth month) {
    List<WorkStatus> items = workStatusRepository.findOverlapping(month.atDay(1), month.atEndOfMonth());
    // 비활성 팀원 이름도 표시
    Map<Long, String> names = memberService.findNamesByIds(
      items.stream().map(WorkStatus::getMemberId).distinct().toList());
    return items.stream()
      .map(ws -> WorkStatusResponse.from(ws, names.getOrDefault(ws.getMemberId(), "")))
      .sorted(Comparator.comparing(WorkStatusResponse::type)
        .thenComparing(WorkStatusResponse::memberName)
        .thenComparing(WorkStatusResponse::startDate))
      .toList();
  }

  @Transactional
  public WorkStatusResponse create(WorkStatusRequest request, Long currentUserId) {
    validator.validate(request);
    requireCanManage(currentUserId, request.memberId());
    Member target = getActiveTarget(request.memberId());
    List<WorkStatus> overlapping = findOverlapping(request, null);
    List<WorkStatus> mergeable = mergeableLeaves(request, overlapping);
    rejectConflicting(request, overlapping, mergeable);
    if (!mergeable.isEmpty()) {
      // 겹치는 연차가 있으면 새로 만들지 않고 기존 연차를 합친 기간으로 늘림
      WorkStatus kept = mergeable.get(0);
      mergeInto(kept, request, mergeable);
      publishChanged(WorkStatusAction.UPDATED, kept, target.getName(), currentUserId);
      return WorkStatusResponse.from(kept, target.getName());
    }
    WorkStatus saved = workStatusRepository.save(WorkStatus.create(request.memberId(), request.type(),
      request.startDate(), request.endDate(), request.halfDayPeriod(), request.startTime(),
      request.endTime(), request.place(), request.content(), currentUserId));
    publishChanged(WorkStatusAction.CREATED, saved, target.getName(), currentUserId);
    return WorkStatusResponse.from(saved, target.getName());
  }

  @Transactional
  public WorkStatusResponse update(Long id, WorkStatusRequest request, Long currentUserId) {
    WorkStatus ws = workStatusRepository.findById(id)
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    // 원래 대상자와 바꿀 대상자 모두 다룰 수 있어야 함
    requireCanManage(currentUserId, ws.getMemberId());
    requireCanManage(currentUserId, request.memberId());
    validator.validate(request);
    Member target = getActiveTarget(request.memberId());
    List<WorkStatus> overlapping = findOverlapping(request, id);
    List<WorkStatus> mergeable = mergeableLeaves(request, overlapping);
    rejectConflicting(request, overlapping, mergeable);
    keepOtherDays(ws, request, currentUserId);
    if (!mergeable.isEmpty()) {
      mergeInto(ws, request, mergeable);
      publishChanged(WorkStatusAction.UPDATED, ws, target.getName(), currentUserId);
      return WorkStatusResponse.from(ws, target.getName());
    }
    ws.change(request.memberId(), request.type(), request.startDate(), request.endDate(),
      request.halfDayPeriod(), request.startTime(), request.endTime(), request.place(),
      request.content());
    publishChanged(WorkStatusAction.UPDATED, ws, target.getName(), currentUserId);
    return WorkStatusResponse.from(ws, target.getName());
  }

  @Transactional
  public void delete(Long id, Long currentUserId) {
    WorkStatus ws = workStatusRepository.findById(id)
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    requireCanManage(currentUserId, ws.getMemberId());
    String memberName = memberService.findNamesByIds(List.of(ws.getMemberId())).getOrDefault(ws.getMemberId(), "");
    workStatusRepository.delete(ws);
    publishChanged(WorkStatusAction.DELETED, ws, memberName, currentUserId);
  }

  // 근무 상황표를 열어 둔 다른 화면에 변경 알림 (저장 확정 후 전송), 팀장 이상에게 남길 변경 알림
  private void publishChanged(WorkStatusAction action, WorkStatus ws, String memberName, Long actorId) {
    events.publishEvent(new LiveUpdateEvent(LiveUpdateEvent.WORK_STATUS));
    events.publishEvent(new WorkStatusChangedEvent(action, actorId,
      WorkStatusLabelFormatter.format(memberName, ws), ws.getStartDate(), ws.getEndDate()));
  }

  // 본인 근무 상황은 누구나, 다른 팀원 것은 관리자·개발자만 등록·수정·삭제
  private void requireCanManage(Long currentUserId, Long memberId) {
    if (currentUserId.equals(memberId)) return;
    boolean manager = memberRepository.findById(currentUserId)
      .filter(Member::isActive)
      .map(m -> m.isAdmin() || m.isDeveloper())
      .orElse(false);
    if (!manager) {
      throw new BusinessException(ErrorCode.FORBIDDEN, "다른 팀원의 근무 상황은 관리자만 등록·수정·삭제할 수 있습니다.");
    }
  }

  // 같은 날짜에 함께 둘 수 없는 근무 상황이면 거부 (기준은 WorkStatusConflict)
  // 예전에는 같은 날 연차를 두 번 넣으면 연차 표 사용 일수가 두 번 빠져 잔여가 음수로 보였음
  private void rejectConflicting(WorkStatusRequest request, List<WorkStatus> overlapping, List<WorkStatus> mergeable) {
    overlapping.stream()
      .filter(existing -> !mergeable.contains(existing))
      .filter(existing -> WorkStatusConflict.conflicts(request.type(), request.halfDayPeriod(),
        existing.getType(), existing.getHalfDayPeriod()))
      .findFirst()
      .ifPresent(existing -> {
        String label = WorkStatusConflict.describe(existing.getType(), existing.getHalfDayPeriod());
        throw new BusinessException(ErrorCode.WORK_STATUS_DUPLICATED, "같은 날짜에 이미 " + label
          + WorkStatusConflict.subjectParticle(label) + " 등록되어 있습니다.");
      });
  }

  // 여러 날짜 항목 중 하루만 다른 종류로 바꾸면 (예: 3일 연차 중 하루를 반차로) 나머지 날짜는 원래대로 남김
  // 예전에는 기간 전체가 바꾼 하루로 줄어 나머지 날짜 연차가 사라졌음
  private void keepOtherDays(WorkStatus ws, WorkStatusRequest request, Long currentUserId) {
    LocalDate day = request.startDate();
    boolean split = ws.getType() != request.type()
      && ws.getStartDate().isBefore(ws.getEndDate())
      && day.equals(request.endDate())
      && !day.isBefore(ws.getStartDate()) && !day.isAfter(ws.getEndDate());
    if (!split) return;
    if (ws.getStartDate().isBefore(day)) {
      workStatusRepository.save(copyOf(ws, ws.getStartDate(), day.minusDays(1), currentUserId));
    }
    if (ws.getEndDate().isAfter(day)) {
      workStatusRepository.save(copyOf(ws, day.plusDays(1), ws.getEndDate(), currentUserId));
    }
  }

  private static WorkStatus copyOf(WorkStatus ws, LocalDate start, LocalDate end, Long currentUserId) {
    return WorkStatus.create(ws.getMemberId(), ws.getType(), start, end, ws.getHalfDayPeriod(), ws.getStartTime(),
      ws.getEndTime(), ws.getPlace(), ws.getContent(), currentUserId);
  }

  // 연차를 넣을 때 막지 않고 합칠 항목 (합친 날은 한 번만 표시·차감)
  // 날짜가 겹치는 연차, 그리고 연차 기간 안에 들어오는 반차·반반차·공가는 그 항목을 연차로 고친 것처럼 처리
  private List<WorkStatus> mergeableLeaves(WorkStatusRequest request, List<WorkStatus> overlapping) {
    if (request.type() != WorkStatusType.LEAVE) return List.of();
    return overlapping.stream()
      .filter(existing -> existing.getType() == WorkStatusType.LEAVE
        || (existing.getType().isDayOff()
          && !existing.getStartDate().isBefore(request.startDate())
          && !existing.getEndDate().isAfter(request.endDate())))
      .toList();
  }

  // 같은 팀원이 요청 기간에 이미 가진 근무 상황 (수정 중인 자기 자신은 뺌)
  private List<WorkStatus> findOverlapping(WorkStatusRequest request, Long excludeId) {
    return workStatusRepository.findMemberOverlapping(request.memberId(), request.startDate(), request.endDate()).stream()
      .filter(existing -> !existing.getId().equals(excludeId))
      .toList();
  }

  // 요청 기간과 합칠 연차들의 기간을 모두 덮도록 target을 바꾸고, target이 아닌 나머지 연차는 지움
  private void mergeInto(WorkStatus target, WorkStatusRequest request, List<WorkStatus> others) {
    LocalDate start = request.startDate();
    LocalDate end = request.endDate();
    for (WorkStatus other : others) {
      if (other.getStartDate().isBefore(start)) start = other.getStartDate();
      if (other.getEndDate().isAfter(end)) end = other.getEndDate();
    }
    workStatusRepository.deleteAll(others.stream().filter(other -> other != target).toList());
    workStatusRepository.flush();
    target.change(request.memberId(), WorkStatusType.LEAVE, start, end, null, null, null, null, null);
  }

  // 등록 대상 팀원이 없거나 비활성이면 입력 오류
  // 같은 팀원 등록·수정을 차례로 처리하도록 잠가 동시에 저장해도 중복 휴무가 생기지 않게 함
  private Member getActiveTarget(Long memberId) {
    return memberRepository.findForUpdateById(memberId)
      .filter(Member::isActive)
      .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_INPUT,
        "비활성 팀원에게는 등록할 수 없습니다"));
  }
}
