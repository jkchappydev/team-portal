package dev.jkchappy.portal.workstatus;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.workstatus.WorkStatusHistoryRepository.LogRow;
import dev.jkchappy.portal.workstatus.dto.WorkStatusHistoryResponse;
import dev.jkchappy.portal.workstatus.dto.WorkStatusHistoryResponse.Snapshot;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 근무 상황 입력 창의 변경 이력 (누가, 언제, 무엇을 무엇으로 바꿨는지)
@Service
@RequiredArgsConstructor
public class WorkStatusHistoryService {

  static final int MAX_ITEMS = 20;

  private final WorkStatusHistoryRepository historyRepository;
  private final WorkStatusRepository workStatusRepository;
  private final MemberRepository memberRepository;
  private final MemberService memberService;

  // 변경 한 건 (before·after: 그때의 행 전체, 알 수 없으면 null)
  private record Change(String id, WorkStatusAction action, Long actorId, Instant changedAt,
    Map<String, Object> before, Map<String, Object> after) {}

  // 수정 창: 근무 상황 한 건의 이력
  @Transactional(readOnly = true)
  public List<WorkStatusHistoryResponse> findByWorkStatus(Long id, Long userId) {
    WorkStatus ws = workStatusRepository.findById(id).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    requireCanView(userId, ws.getMemberId());
    return toResponses(historyRepository.findByWorkStatus(id, MAX_ITEMS), historyRepository.findUnlogged(id));
  }

  // 등록 창: 대상자의 최근 이력 (삭제된 근무 상황 포함)
  @Transactional(readOnly = true)
  public List<WorkStatusHistoryResponse> findByMember(Long memberId, Long userId) {
    requireCanView(userId, memberId);
    return toResponses(historyRepository.findByMember(memberId, MAX_ITEMS),
      historyRepository.findUnloggedByMember(memberId, MAX_ITEMS));
  }

  // 등록·수정과 같은 기준: 본인 것은 누구나, 다른 팀원 것은 관리자·개발자만
  private void requireCanView(Long userId, Long memberId) {
    if (userId.equals(memberId)) return;
    boolean manager = memberRepository.findById(userId)
      .filter(Member::isActive)
      .map(m -> m.isAdmin() || m.isDeveloper())
      .orElse(false);
    if (!manager) throw new BusinessException(ErrorCode.FORBIDDEN, "다른 팀원의 변경 이력은 관리자만 조회할 수 있습니다.");
  }

  private List<WorkStatusHistoryResponse> toResponses(List<LogRow> logs, List<Map<String, Object>> unlogged) {
    List<Change> changes = new ArrayList<>();
    // 수정 이력에는 바뀐 칸만 있으므로, 지금 값에서 최근순으로 되돌려 가며 그때의 행 전체를 만듦
    Map<String, Map<String, Object>> states = new LinkedHashMap<>();
    Set<String> created = new HashSet<>();
    for (LogRow log : logs) {
      Map<String, Object> after = states.getOrDefault(log.rowId(), log.current());
      switch (log.action()) {
        case "INSERT" -> {
          created.add(log.rowId());
          changes.add(change(log, WorkStatusAction.CREATED, null, log.newValues()));
        }
        case "DELETE" -> {
          states.put(log.rowId(), log.oldValues());
          changes.add(change(log, WorkStatusAction.DELETED, log.oldValues(), null));
        }
        default -> {
          // 조회 중에 삭제된 행은 되돌릴 기준 값이 없으므로 제외
          if (after == null) continue;
          Map<String, Object> before = new HashMap<>(after);
          before.putAll(log.oldValues());
          states.put(log.rowId(), before);
          changes.add(change(log, WorkStatusAction.UPDATED, before, after));
        }
      }
    }
    // 등록 이력이 없는 행은 행에 남은 등록·수정 시각으로 보완 (개수 제한으로 잘린 등록 이력은 더 오래된 것이라 아래에서 함께 잘림)
    Stream.concat(states.entrySet().stream().filter(e -> !created.contains(e.getKey())).map(Map.Entry::getValue),
      unlogged.stream()).forEach(row -> addUnlogged(changes, row));

    List<Change> shown = changes.stream()
      .sorted(Comparator.comparing(Change::changedAt).reversed())
      .limit(MAX_ITEMS)
      .toList();
    Map<Long, String> names = memberService.findNamesByIds(shown.stream()
      .flatMap(c -> Stream.of(c.actorId(), memberId(c.before()), memberId(c.after())))
      .filter(Objects::nonNull).distinct().toList());
    return shown.stream().map(c -> {
      // 대상자를 바꾼 수정만 이름을 붙임
      boolean moved = c.before() != null && c.after() != null && !memberId(c.before()).equals(memberId(c.after()));
      return new WorkStatusHistoryResponse(c.id(), c.action(), c.actorId() == null ? null : names.get(c.actorId()),
        c.changedAt(), snapshot(c.before(), moved, names), snapshot(c.after(), moved, names));
    }).toList();
  }

  private static Change change(LogRow log, WorkStatusAction action, Map<String, Object> before, Map<String, Object> after) {
    return new Change("log-" + log.id(), action, log.actorId(), log.changedAt(), before, after);
  }

  // row: 이력으로 알 수 있는 가장 오래된 값
  private static void addUnlogged(List<Change> changes, Map<String, Object> row) {
    Instant createdAt = instant(row, "created_at");
    Instant updatedAt = instant(row, "updated_at");
    if (createdAt == null) return;
    // 등록 뒤 이력 없이 수정된 적이 있으면 등록 당시 내용은 알 수 없음
    boolean edited = updatedAt != null && Duration.between(createdAt, updatedAt).toMillis() > 1000;
    if (edited) {
      changes.add(new Change("updated-" + row.get("id"), WorkStatusAction.UPDATED, number(row, "updated_by"), updatedAt, null, row));
    }
    changes.add(new Change("created-" + row.get("id"), WorkStatusAction.CREATED, number(row, "created_by"), createdAt, null,
      edited ? null : row));
  }

  // 기간은 따로 내려 주므로 표기 문자열에는 넣지 않도록 하루짜리로 만들어 표기
  private static Snapshot snapshot(Map<String, Object> row, boolean withName, Map<Long, String> names) {
    if (row == null) return null;
    LocalDate start = LocalDate.parse(text(row, "start_date"));
    String period = text(row, "half_day_period");
    WorkStatus day = WorkStatus.create(memberId(row), WorkStatusType.valueOf(text(row, "type")), start, start,
      period == null ? null : HalfDayPeriod.valueOf(period), time(row, "start_time"), time(row, "end_time"),
      text(row, "place"), text(row, "content"), null);
    String name = withName ? names.getOrDefault(memberId(row), "") : "";
    return new Snapshot(WorkStatusLabelFormatter.format(name, day).trim(), start, LocalDate.parse(text(row, "end_date")));
  }

  private static Long memberId(Map<String, Object> row) {
    return row == null ? null : number(row, "member_id");
  }

  private static Long number(Map<String, Object> row, String column) {
    return row.get(column) instanceof Number value ? value.longValue() : null;
  }

  private static String text(Map<String, Object> row, String column) {
    return row.get(column) == null ? null : row.get(column).toString();
  }

  private static LocalTime time(Map<String, Object> row, String column) {
    String value = text(row, column);
    return value == null ? null : LocalTime.parse(value);
  }

  private static Instant instant(Map<String, Object> row, String column) {
    String value = text(row, column);
    return value == null ? null : OffsetDateTime.parse(value).toInstant();
  }
}
