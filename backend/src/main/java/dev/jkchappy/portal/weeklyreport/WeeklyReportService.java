package dev.jkchappy.portal.weeklyreport;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberOrder;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.weeklyreport.dto.EditedPage;
import dev.jkchappy.portal.weeklyreport.dto.MyWbsTask;
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReportHistory;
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
  // 제목이 빈 페이지를 가져올 때 적는 내용 (작성 화면과 같은 문구)
  static final String UNTITLED = "제목 없음";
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
      section(rows, previous, DONE), tasks, pages);
  }

  // 내 보고 저장: 항목은 통째로 바꾸고, 제출하면 제출 시각을 남김 (제출 뒤에도 고쳐 다시 제출할 수 있음)
  @Transactional
  public MyWeeklyReport save(Long memberId, LocalDate weekStart, WeeklyReportRequest request) {
    requireMonday(weekStart);
    // 다음 주보다 먼 미래 보고는 받지 않음
    if (weekStart.isAfter(currentReportWeek(clock).plusWeeks(1))) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "다음 주까지만 쓸 수 있습니다.");
    }
    List<WeeklyReportItem> done = clean(request.done(), true);
    List<WeeklyReportItem> plan = clean(request.plan(), false);
    String issue = request.issue() == null || request.issue().isBlank() ? null : request.issue().strip();
    if (issue != null && issue.length() > MAX_ISSUE) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이슈·요청은 " + MAX_ISSUE + "자까지 적을 수 있습니다.");
    }
    // 내용을 모두 지우고 저장하면 보고를 지워 미작성으로 돌림 (항목은 연쇄 삭제), 저장한 적 없으면 빈 보고를 만들지 않음
    if (done.isEmpty() && plan.isEmpty() && issue == null) {
      int deleted = jdbcTemplate.update("delete from weekly_report where member_id = ? and week_start = ?", memberId, weekStart);
      if (deleted == 0) {
        throw new BusinessException(ErrorCode.INVALID_INPUT, "작성한 내용이 없습니다.");
      }
      return findMine(memberId, weekStart);
    }
    requireSpaces(done, plan);
    Map<Long, String> titles = requireDocuments(done, plan);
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
    addInserts(inserts, titles, reportId, DONE, done);
    addInserts(inserts, titles, reportId, PLAN, plan);
    if (!inserts.isEmpty()) {
      jdbcTemplate.batchUpdate("insert into weekly_report_item (report_id, section, space_id, content, progress, sort_order, document_id, follow_title) "
        + "values (?, ?, ?, ?, ?, ?, ?, ?)", inserts);
    }
    return findMine(memberId, weekStart);
  }

  // 나의 업무: 내가 쓴 보고를 한 해(그 주 월요일 기준)씩 최근 주부터, 항목은 한 번에 읽음
  // year가 없으면 보고가 있는 가장 최근 해(없으면 올해), years는 연도 선택용으로 보고가 있는 해 전체(최근부터)
  @Transactional(readOnly = true)
  public MyWeeklyReportHistory findMyHistory(Long memberId, Integer year) {
    List<Integer> years = jdbcTemplate.queryForList("select distinct extract(year from week_start)::int as y from weekly_report "
      + "where member_id = ? order by y desc", Integer.class, memberId);
    int target = year != null ? year : years.isEmpty() ? LocalDate.now(clock.withZone(SEOUL)).getYear() : years.get(0);
    List<Report> reports = new ArrayList<>();
    List<LocalDate> weeks = new ArrayList<>();
    // 한 해는 최대 53주라 나눠 읽지 않음 ((member_id, week_start) 유니크 인덱스로 범위 조회)
    jdbcTemplate.query("select id, member_id, status, submitted_at, updated_at, issue, week_start from weekly_report "
        + "where member_id = ? and week_start >= ? and week_start < ? order by week_start desc", rs -> {
        reports.add(toReport(rs));
        weeks.add(rs.getDate("week_start").toLocalDate());
      }, memberId, LocalDate.of(target, 1, 1), LocalDate.of(target + 1, 1, 1));
    Map<Long, List<Row>> rows = loadItems(reports.stream().map(Report::id).toList());
    List<MyWeeklyReportHistory.Entry> entries = new ArrayList<>();
    for (int i = 0; i < reports.size(); i++) {
      Report r = reports.get(i);
      entries.add(new MyWeeklyReportHistory.Entry(weeks.get(i), r.status(), r.submittedAt(), r.updatedAt(),
        section(rows, r, DONE), section(rows, r, PLAN), r.issue()));
    }
    return new MyWeeklyReportHistory(target, years, entries);
  }

  // 한 주의 팀 보고: 볼 팀의 팀원만(팀원 목록 순서), 팀원 수와 상관없이 쿼리 몇 번으로 읽음 (팀이 정해지지 않으면 빈 보고)
  @Transactional(readOnly = true)
  public TeamWeeklyReport findTeam(LocalDate weekStart, String team) {
    requireMonday(weekStart);
    if (team == null) return new TeamWeeklyReport(weekStart, List.of());
    // 그 팀 팀원의 보고만 조회 (전 직원 보고를 읽지 않음)
    List<Member> candidates = memberRepository.findNotDeletedBeforeInTeam(weekStart, team);
    List<Long> memberIds = candidates.stream().map(Member::getId).toList();
    Map<Long, Report> current = reportsOfWeek(weekStart, memberIds);
    // 재직 팀원 + 퇴사 처리한 날이 속한 주(월~일)까지의 퇴사자 + 그 주에 쓴 보고가 있는 비활성 팀원
    // (월요일 기준이라 deletedOn >= 그 주 월요일이면 퇴사한 주이거나 그 전 주)
    List<Member> members = MemberOrder.sorted(candidates.stream()
      .filter(m -> m.isActive() || m.isDeleted() || current.containsKey(m.getId()))
      .toList());
    Map<Long, Report> previous = reportsOfWeek(weekStart.minusWeeks(1), memberIds);
    List<Long> ids = new ArrayList<>();
    current.values().forEach(r -> ids.add(r.id()));
    previous.values().forEach(r -> ids.add(r.id()));
    Map<Long, List<Row>> rows = loadItems(ids);
    List<TeamWeeklyReport.MemberReport> result = members.stream().map(m -> {
      Report report = current.get(m.getId());
      List<WeeklyReportItem> done = section(rows, report, DONE);
      List<WeeklyReportItem> previousPlan = section(rows, previous.get(m.getId()), PLAN);
      Set<String> finished = new HashSet<>();
      done.stream().filter(d -> d.progress() == null || d.progress() >= 100).forEach(d -> finished.add(key(d)));
      int previousDone = (int) previousPlan.stream().filter(p -> finished.contains(key(p))).count();
      return new TeamWeeklyReport.MemberReport(m.getId(), m.getName(), m.getJobRank(), memberState(m),
        report == null ? "NONE" : report.status(), report == null ? null : report.submittedAt(),
        done, section(rows, report, PLAN), report == null ? null : report.issue(),
        previousPlan.size(), previousDone);
    }).toList();
    return new TeamWeeklyReport(weekStart, result);
  }

  // 팀원 상태: ACTIVE(재직) · INACTIVE(비활성) · DELETED(퇴사로 삭제)
  private static String memberState(Member member) {
    if (member.isDeleted()) {
      return "DELETED";
    }
    return member.isActive() ? "ACTIVE" : "INACTIVE";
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

  private Map<Long, Report> reportsOfWeek(LocalDate weekStart, Collection<Long> memberIds) {
    Map<Long, Report> map = new HashMap<>();
    if (memberIds.isEmpty()) {
      return map;
    }
    namedJdbc.query("select id, member_id, status, submitted_at, updated_at, issue from weekly_report "
        + "where week_start = :weekStart and member_id in (:memberIds)",
      new MapSqlParameterSource("weekStart", weekStart).addValue("memberIds", memberIds),
      (rs, i) -> toReport(rs)).forEach(r -> map.put(r.memberId(), r));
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
    namedJdbc.query("select i.report_id, i.section, i.space_id, i.content, i.progress, i.document_id, "
        + "case when i.follow_title then d.title end as live_title from weekly_report_item i "
        + "left join document d on d.id = i.document_id "
        + "where i.report_id in (:ids) order by i.report_id, i.section, i.sort_order",
      new MapSqlParameterSource("ids", reportIds), (rs, i) -> {
        Long spaceId = rs.getObject("space_id") == null ? null : rs.getLong("space_id");
        Integer progress = rs.getObject("progress") == null ? null : rs.getInt("progress");
        Long documentId = rs.getObject("document_id") == null ? null : rs.getLong("document_id");
        return new Row(rs.getLong("report_id"), rs.getString("section"),
          new WeeklyReportItem(spaceId, liveContent(rs.getString("content"), rs.getString("live_title")), progress, documentId));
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
      .map(i -> new WeeklyReportItem(i.spaceId(), i.content().strip(), withProgress ? i.progress() : null, i.documentId()))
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
      throw new BusinessException(ErrorCode.INVALID_INPUT, "없는 프로젝트를 골랐습니다.");
    }
  }

  // 없는 페이지를 연결한 항목은 거절 (없는 ID로 저장하다 실패하지 않게 미리 확인, 휴지통의 페이지는 그대로 허용)
  // 돌려주는 값: 제목을 따라갈 수 있는 페이지(일정·파일·프로젝트 본문 제외)의 화면 표시 제목
  private Map<Long, String> requireDocuments(List<WeeklyReportItem> done, List<WeeklyReportItem> plan) {
    Set<Long> ids = new HashSet<>();
    done.forEach(i -> addDocument(ids, i));
    plan.forEach(i -> addDocument(ids, i));
    Map<Long, String> titles = new HashMap<>();
    if (ids.isEmpty()) {
      return titles;
    }
    Set<Long> found = new HashSet<>();
    namedJdbc.query("select d.id, d.title, d.kind = 'PAGE' and not exists "
        + "(select 1 from space s where s.home_document_id = d.id) as followable from document d where d.id in (:ids)",
      new MapSqlParameterSource("ids", ids), rs -> {
        found.add(rs.getLong("id"));
        if (rs.getBoolean("followable")) {
          titles.put(rs.getLong("id"), shownTitle(rs.getString("title")));
        }
      });
    if (found.size() != ids.size()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "없는 페이지를 연결했습니다.");
    }
    return titles;
  }

  // 화면에 보이는 페이지 제목 (작성 화면이 빈 제목을 "제목 없음"으로 가져옴)
  private static String shownTitle(String title) {
    return title == null || title.isBlank() ? UNTITLED : title.strip();
  }

  // 제목을 따르는 항목은 페이지의 지금 제목, 아니면 적은 내용 그대로
  private static String liveContent(String content, String liveTitle) {
    return liveTitle == null ? content : shownTitle(liveTitle);
  }

  private static void addDocument(Set<Long> ids, WeeklyReportItem item) {
    if (item.documentId() != null) {
      ids.add(item.documentId());
    }
  }

  private static void addSpace(Set<Long> ids, WeeklyReportItem item) {
    if (item.spaceId() != null) {
      ids.add(item.spaceId());
    }
  }

  // 연결된 페이지 제목을 그대로 적은 항목은 제목을 따라감 (직접 고쳐 적은 내용은 그대로 둠)
  private static void addInserts(List<Object[]> inserts, Map<Long, String> titles, Long reportId, String section,
      List<WeeklyReportItem> items) {
    for (int i = 0; i < items.size(); i++) {
      WeeklyReportItem item = items.get(i);
      boolean follow = item.documentId() != null && item.content().equals(titles.get(item.documentId()));
      inserts.add(new Object[] {reportId, section, item.spaceId(), item.content(), item.progress(), i, item.documentId(), follow});
    }
  }

  private static void requireMonday(LocalDate weekStart) {
    if (weekStart == null || weekStart.getDayOfWeek() != DayOfWeek.MONDAY) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "주 시작일(월요일)을 넣어 주세요.");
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
