package dev.jkchappy.portal.weeklyreport;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberOrder;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.weeklyreport.dto.EditedPage;
import dev.jkchappy.portal.weeklyreport.dto.MyWbsTask;
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.TeamWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportItem;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportRequest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 주간업무보고: 내 보고 작성·제출과 한 주의 팀 보고 모아보기
@Service
@RequiredArgsConstructor
public class WeeklyReportService {

  static final int MAX_ITEMS = 30;
  static final int MAX_CONTENT = 300;
  static final int MAX_ISSUE = 2000;
  // 이번 주 수정한 페이지는 최근 것부터 이만큼만
  static final int MAX_EDITED_PAGES = 20;
  // 이번 주 내 일정 작업도 마감이 이른 것부터 이만큼만
  static final int MAX_WBS_TASKS = 30;
  static final String DONE = "DONE";
  static final String PLAN = "PLAN";
  static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  private final JdbcTemplate jdbcTemplate;
  private final NamedParameterJdbcTemplate namedJdbc;
  private final MemberRepository memberRepository;
  private final Clock clock;

  private record Report(Long id, Long memberId, String status, Instant submittedAt, Instant updatedAt, String issue) {
  }

  private record Row(Long reportId, String section, WeeklyReportItem item) {
  }

  @Transactional(readOnly = true)
  public MyWeeklyReport findMine(Long memberId, LocalDate weekStart) {
    requireMonday(weekStart);
    Report report = findReport(memberId, weekStart);
    Report previous = findReport(memberId, weekStart.minusWeeks(1));
    Map<Long, List<Row>> rows = loadItems(idsOf(report, previous));
    List<EditedPage> pages = jdbcTemplate.query(
      "select id, title, icon, space_id from document where updated_by = ? and updated_at >= ? and updated_at < ? "
        + "and deleted_at is null and kind = 'PAGE' order by updated_at desc limit ?",
      (rs, i) -> new EditedPage(rs.getLong("id"), rs.getString("title"), rs.getString("icon"), rs.getLong("space_id")),
      memberId, Timestamp.from(startOf(weekStart)), Timestamp.from(startOf(weekStart.plusWeeks(1))), MAX_EDITED_PAGES);
    // 기간이 이번 주(월~일)에 걸친 내 담당 작업 (기간이 없는 작업·휴지통의 일정은 제외)
    List<MyWbsTask> tasks = jdbcTemplate.query(
      "select t.id, t.name, round(t.progress) as progress, t.document_id, d.space_id from wbs_task t "
        + "join wbs_task_assignee a on a.task_id = t.id and a.member_id = ? "
        + "join document d on d.id = t.document_id and d.deleted_at is null "
        + "where t.start_date <= ? and t.end_date >= ? order by t.end_date, t.start_date, t.id limit ?",
      (rs, i) -> new MyWbsTask(rs.getLong("id"), rs.getString("name"), rs.getInt("progress"),
        rs.getLong("document_id"), rs.getLong("space_id")),
      memberId, weekStart.plusDays(6), weekStart, MAX_WBS_TASKS);
    return new MyWeeklyReport(weekStart,
      report == null ? "NONE" : report.status(), report == null ? null : report.submittedAt(),
      report == null ? null : report.updatedAt(),
      section(rows, report, DONE), section(rows, report, PLAN), report == null ? null : report.issue(),
      section(rows, previous, PLAN), tasks, pages);
  }

  // 내 보고 저장: 항목은 통째로 바꾸고, 제출하면 제출 시각을 남김 (제출 뒤에도 고쳐 다시 제출할 수 있음)
  @Transactional
  public MyWeeklyReport save(Long memberId, LocalDate weekStart, WeeklyReportRequest request) {
    requireMonday(weekStart);
    // 다음 주보다 먼 미래 보고는 받지 않음
    if (weekStart.isAfter(currentReportWeek(clock).plusWeeks(1))) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "아직 쓸 수 없는 주입니다.");
    }
    List<WeeklyReportItem> done = clean(request.done(), true);
    List<WeeklyReportItem> plan = clean(request.plan(), false);
    String issue = request.issue() == null || request.issue().isBlank() ? null : request.issue().strip();
    if (issue != null && issue.length() > MAX_ISSUE) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이슈·요청은 " + MAX_ISSUE + "자까지 적을 수 있습니다.");
    }
    requireSpaces(done, plan);
    Instant now = clock.instant();
    Report existing = findReport(memberId, weekStart);
    // 한 번 제출한 보고는 임시 저장해도 제출 상태 유지
    boolean submitted = request.submit() || (existing != null && "SUBMITTED".equals(existing.status()));
    Instant submittedAt = request.submit() ? now : existing == null ? null : existing.submittedAt();
    Long reportId = jdbcTemplate.queryForObject(
      "insert into weekly_report (member_id, week_start, status, issue, submitted_at, updated_at) values (?, ?, ?, ?, ?, ?) "
        + "on conflict (member_id, week_start) do update set status = excluded.status, issue = excluded.issue, "
        + "submitted_at = excluded.submitted_at, updated_at = excluded.updated_at returning id",
      Long.class, memberId, weekStart, submitted ? "SUBMITTED" : "DRAFT", issue,
      submittedAt == null ? null : Timestamp.from(submittedAt), Timestamp.from(now));
    jdbcTemplate.update("delete from weekly_report_item where report_id = ?", reportId);
    List<Object[]> inserts = new ArrayList<>();
    addInserts(inserts, reportId, DONE, done);
    addInserts(inserts, reportId, PLAN, plan);
    if (!inserts.isEmpty()) {
      jdbcTemplate.batchUpdate("insert into weekly_report_item (report_id, section, space_id, content, progress, sort_order) "
        + "values (?, ?, ?, ?, ?, ?)", inserts);
    }
    // 제출하면 그 주에 받은 작성 요청 알림은 확인한 것으로 처리
    if (submitted) {
      jdbcTemplate.update("update weekly_report_reminder set read_at = ? where recipient_id = ? and week_start = ? "
        + "and read_at is null", Timestamp.from(now), memberId, weekStart);
    }
    return findMine(memberId, weekStart);
  }

  // 한 주의 팀 보고: 활성 팀원 전체(팀원 목록 순서), 팀원 수와 상관없이 쿼리 몇 번으로 읽음
  @Transactional(readOnly = true)
  public TeamWeeklyReport findTeam(LocalDate weekStart) {
    requireMonday(weekStart);
    Map<Long, Report> current = reportsOfWeek(weekStart);
    // 활성 팀원 전체 + 그 주에 쓴 보고가 있는 퇴사·비활성 팀원 (기록은 남기고, 쓰지 않은 주에는 미제출로 잡지 않음)
    List<Member> working = memberRepository.findByDeletedOnIsNullOrderByNameAsc().stream().filter(Member::isActive).toList();
    Set<Long> workingIds = new HashSet<>();
    working.forEach(m -> workingIds.add(m.getId()));
    List<Long> formerIds = current.keySet().stream().filter(id -> !workingIds.contains(id)).toList();
    List<Member> all = new ArrayList<>(working);
    if (!formerIds.isEmpty()) {
      all.addAll(memberRepository.findAllById(formerIds));
    }
    List<Member> members = MemberOrder.sorted(all);
    Map<Long, Report> previous = reportsOfWeek(weekStart.minusWeeks(1));
    List<Long> ids = new ArrayList<>();
    current.values().forEach(r -> ids.add(r.id()));
    previous.values().forEach(r -> ids.add(r.id()));
    Map<Long, List<Row>> rows = loadItems(ids);
    Map<Long, Reminded> reminded = remindersOfWeek(weekStart);
    List<TeamWeeklyReport.MemberReport> result = members.stream().map(m -> {
      Report report = current.get(m.getId());
      Reminded reminder = reminded.get(m.getId());
      List<WeeklyReportItem> done = section(rows, report, DONE);
      List<WeeklyReportItem> previousPlan = section(rows, previous.get(m.getId()), PLAN);
      Set<String> finished = new HashSet<>();
      done.stream().filter(d -> d.progress() == null || d.progress() >= 100).forEach(d -> finished.add(key(d)));
      int previousDone = (int) previousPlan.stream().filter(p -> finished.contains(key(p))).count();
      return new TeamWeeklyReport.MemberReport(m.getId(), m.getName(), m.getJobRank(), memberState(m),
        report == null ? "NONE" : report.status(), report == null ? null : report.submittedAt(),
        done, section(rows, report, PLAN), report == null ? null : report.issue(),
        previousPlan.size(), previousDone, reminder == null ? null : reminder.lastAt(),
        reminder != null && reminder.today());
    }).toList();
    return new TeamWeeklyReport(weekStart, result);
  }

  private record Reminded(Instant lastAt, boolean today) {
  }

  // 팀원 상태: ACTIVE(재직) · INACTIVE(비활성) · DELETED(퇴사로 삭제)
  private static String memberState(Member member) {
    if (member.isDeleted()) {
      return "DELETED";
    }
    return member.isActive() ? "ACTIVE" : "INACTIVE";
  }

  // 한 주에 작성 요청 알림을 받은 팀원별 마지막으로 보낸 시각과 오늘 보냈는지
  private Map<Long, Reminded> remindersOfWeek(LocalDate weekStart) {
    Map<Long, Reminded> map = new HashMap<>();
    LocalDate today = LocalDate.now(clock.withZone(SEOUL));
    jdbcTemplate.query("select recipient_id, max(created_at) as last_at, bool_or(sent_on = ?) as today "
        + "from weekly_report_reminder where week_start = ? group by recipient_id",
      (rs, i) -> map.put(rs.getLong("recipient_id"),
        new Reminded(rs.getTimestamp("last_at").toInstant(), rs.getBoolean("today"))), today, weekStart);
    return map;
  }

  // 지난주 계획과 이번 주 한 일을 같은 일로 보는 기준: 프로젝트와 내용(앞뒤 공백 제외)이 같음
  private static String key(WeeklyReportItem item) {
    return item.spaceId() + "\n" + item.content().strip();
  }

  private Report findReport(Long memberId, LocalDate weekStart) {
    return jdbcTemplate.query("select id, member_id, status, submitted_at, updated_at, issue from weekly_report "
        + "where member_id = ? and week_start = ?", (rs, i) -> toReport(rs), memberId, weekStart)
      .stream().findFirst().orElse(null);
  }

  private Map<Long, Report> reportsOfWeek(LocalDate weekStart) {
    Map<Long, Report> map = new HashMap<>();
    jdbcTemplate.query("select id, member_id, status, submitted_at, updated_at, issue from weekly_report where week_start = ?",
      (rs, i) -> toReport(rs), weekStart).forEach(r -> map.put(r.memberId(), r));
    return map;
  }

  private static Report toReport(ResultSet rs) throws SQLException {
    Timestamp submitted = rs.getTimestamp("submitted_at");
    return new Report(rs.getLong("id"), rs.getLong("member_id"), rs.getString("status"),
      submitted == null ? null : submitted.toInstant(), rs.getTimestamp("updated_at").toInstant(), rs.getString("issue"));
  }

  private Map<Long, List<Row>> loadItems(Collection<Long> reportIds) {
    Map<Long, List<Row>> map = new HashMap<>();
    if (reportIds.isEmpty()) {
      return map;
    }
    namedJdbc.query("select report_id, section, space_id, content, progress from weekly_report_item "
        + "where report_id in (:ids) order by report_id, section, sort_order",
      new MapSqlParameterSource("ids", reportIds), (rs, i) -> {
        Long spaceId = rs.getObject("space_id") == null ? null : rs.getLong("space_id");
        Integer progress = rs.getObject("progress") == null ? null : rs.getInt("progress");
        return new Row(rs.getLong("report_id"), rs.getString("section"),
          new WeeklyReportItem(spaceId, rs.getString("content"), progress));
      }).forEach(row -> map.computeIfAbsent(row.reportId(), k -> new ArrayList<>()).add(row));
    return map;
  }

  private static List<Long> idsOf(Report... reports) {
    List<Long> ids = new ArrayList<>();
    for (Report r : reports) {
      if (r != null) {
        ids.add(r.id());
      }
    }
    return ids;
  }

  private static List<WeeklyReportItem> section(Map<Long, List<Row>> rows, Report report, String section) {
    if (report == null) {
      return List.of();
    }
    return rows.getOrDefault(report.id(), List.of()).stream()
      .filter(r -> r.section().equals(section)).map(Row::item).toList();
  }

  // 빈 줄은 빼고 길이·개수·진행률 확인 (계획 항목은 진행률을 저장하지 않음)
  private static List<WeeklyReportItem> clean(List<WeeklyReportItem> items, boolean withProgress) {
    if (items == null) {
      return List.of();
    }
    List<WeeklyReportItem> result = items.stream().filter(Objects::nonNull)
      .filter(i -> i.content() != null && !i.content().isBlank())
      .map(i -> new WeeklyReportItem(i.spaceId(), i.content().strip(), withProgress ? i.progress() : null))
      .toList();
    if (result.size() > MAX_ITEMS) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "항목은 " + MAX_ITEMS + "개까지 적을 수 있습니다.");
    }
    for (WeeklyReportItem item : result) {
      if (item.content().length() > MAX_CONTENT) {
        throw new BusinessException(ErrorCode.INVALID_INPUT, "항목 내용은 " + MAX_CONTENT + "자까지 적을 수 있습니다.");
      }
      if (item.progress() != null && (item.progress() < 0 || item.progress() > 100)) {
        throw new BusinessException(ErrorCode.INVALID_INPUT, "진행률은 0에서 100 사이로 적어 주세요.");
      }
    }
    return result;
  }

  // 지운 프로젝트를 고른 항목은 거절 (없는 ID로 저장하다 실패하지 않게 미리 확인)
  private void requireSpaces(List<WeeklyReportItem> done, List<WeeklyReportItem> plan) {
    Set<Long> ids = new HashSet<>();
    done.forEach(i -> addSpace(ids, i));
    plan.forEach(i -> addSpace(ids, i));
    if (ids.isEmpty()) {
      return;
    }
    Integer found = namedJdbc.queryForObject("select count(*) from space where id in (:ids) and deleted_at is null",
      new MapSqlParameterSource("ids", ids), Integer.class);
    if (found == null || found != ids.size()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "없는 프로젝트가 포함되어 있습니다.");
    }
  }

  private static void addSpace(Set<Long> ids, WeeklyReportItem item) {
    if (item.spaceId() != null) {
      ids.add(item.spaceId());
    }
  }

  private static void addInserts(List<Object[]> inserts, Long reportId, String section, List<WeeklyReportItem> items) {
    for (int i = 0; i < items.size(); i++) {
      WeeklyReportItem item = items.get(i);
      inserts.add(new Object[] {reportId, section, item.spaceId(), item.content(), item.progress(), i});
    }
  }

  private static void requireMonday(LocalDate weekStart) {
    if (weekStart == null || weekStart.getDayOfWeek() != DayOfWeek.MONDAY) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "주의 시작일(월요일)이 필요합니다.");
    }
  }

  static LocalDate mondayOf(LocalDate date) {
    return date.with(DayOfWeek.MONDAY);
  }

  // 지금 보고할 주의 월요일 (화면과 같은 기준: 토요일은 지난 월~금, 일요일은 다가오는 주)
  static LocalDate reportWeekOf(LocalDate date) {
    return date.getDayOfWeek() == DayOfWeek.SUNDAY ? date.plusDays(1) : mondayOf(date);
  }

  // 서울 시각 기준 지금 보고할 주
  static LocalDate currentReportWeek(Clock clock) {
    return reportWeekOf(LocalDate.now(clock.withZone(SEOUL)));
  }

  private static Instant startOf(LocalDate date) {
    return date.atStartOfDay(SEOUL).toInstant();
  }
}
