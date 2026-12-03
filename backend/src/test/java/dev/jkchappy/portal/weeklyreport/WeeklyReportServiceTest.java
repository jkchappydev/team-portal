package dev.jkchappy.portal.weeklyreport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.TeamWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportItem;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportRequest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, WeeklyReportService.class, WeeklyReportServiceTest.FixedClock.class})
class WeeklyReportServiceTest {

  // 2026-12-02(수) 12:00 KST, 그 주 월요일은 11-30
  static final Instant NOW = Instant.parse("2026-12-02T03:00:00Z");
  static final LocalDate WEEK = LocalDate.of(2026, 11, 30);

  @TestConfiguration
  static class FixedClock {
    @Bean
    Clock clock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }
  }

  @Autowired
  private WeeklyReportService service;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  private Long me;
  private Long other;
  private Long portal;

  @BeforeEach
  void setUp() {
    me = memberRepository.save(Member.create("나")).getId();
    other = memberRepository.save(Member.create("동료")).getId();
    portal = spaceRepository.save(Space.create("팀 포털", null, me)).getId();
  }

  private WeeklyReportItem item(String content, Integer progress) {
    return new WeeklyReportItem(portal, content, progress);
  }

  @Test
  void save_draftThenSubmit_keepsItemsInOrder_andSkipsBlankRows() {
    MyWeeklyReport draft = service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("편집기 수정", 100), item("  ", null), item("회귀 테스트", 80)),
      List.of(item("API 설계", 50)), "  ", false));

    assertThat(draft.status()).isEqualTo("DRAFT");
    assertThat(draft.submittedAt()).isNull();
    assertThat(draft.done()).extracting(WeeklyReportItem::content).containsExactly("편집기 수정", "회귀 테스트");
    // 계획 항목은 진행률을 저장하지 않음
    assertThat(draft.plan()).containsExactly(new WeeklyReportItem(portal, "API 설계", null));
    assertThat(draft.issue()).isNull();

    MyWeeklyReport submitted = service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("편집기 수정", 100)), List.of(), "서버 증설 필요", true));
    assertThat(submitted.status()).isEqualTo("SUBMITTED");
    assertThat(submitted.submittedAt()).isEqualTo(NOW);
    assertThat(submitted.done()).hasSize(1);

    // 제출한 뒤 임시 저장해도 제출 상태 유지
    assertThat(service.save(me, WEEK, new WeeklyReportRequest(List.of(), List.of(), null, false)).status())
      .isEqualTo("SUBMITTED");
  }

  @Test
  void findMine_showsLastWeeksPlan_andPagesIEditedThisWeek() {
    service.save(me, WEEK.minusWeeks(1), new WeeklyReportRequest(List.of(), List.of(item("API 설계", null)), null, true));
    Long page = documentRepository.saveAndFlush(Document.create(portal, "요구사항", me)).getId();
    Long oldPage = documentRepository.saveAndFlush(Document.create(portal, "지난 문서", me)).getId();
    Long othersPage = documentRepository.saveAndFlush(Document.create(portal, "남의 문서", other)).getId();
    jdbcTemplate.update("update document set updated_at = ?, updated_by = ? where id = ?", Timestamp.from(NOW), me, page);
    jdbcTemplate.update("update document set updated_at = ?, updated_by = ? where id = ?",
      Timestamp.from(Instant.parse("2026-11-29T10:00:00Z")), me, oldPage);
    jdbcTemplate.update("update document set updated_at = ?, updated_by = ? where id = ?", Timestamp.from(NOW), other, othersPage);

    MyWeeklyReport mine = service.findMine(me, WEEK);

    assertThat(mine.status()).isEqualTo("NONE");
    assertThat(mine.previousPlan()).extracting(WeeklyReportItem::content).containsExactly("API 설계");
    assertThat(mine.editedPages()).extracting(p -> p.title()).containsExactly("요구사항");
  }

  @Test
  void findMine_showsMyWbsTasksOverlappingThisWeek_soonestEndFirst() {
    Long doc = documentRepository.saveAndFlush(Document.createWbs(portal, "일정", me)).getId();
    Long otherDoc = documentRepository.saveAndFlush(Document.createWbs(portal, "지운 일정", me)).getId();
    jdbcTemplate.update("update document set deleted_at = now() where id = ?", otherDoc);
    task(doc, "이번 주에 끝남", "2026-11-20", "2026-12-01", 40.6, me);
    task(doc, "다음 주까지", "2026-12-02", "2026-12-10", 0, me);
    task(doc, "지난주에 끝남", "2026-11-16", "2026-11-29", 100, me);
    task(doc, "남의 작업", "2026-12-01", "2026-12-02", 0, other);
    task(doc, "기간 없음", null, null, 0, me);
    task(otherDoc, "지운 일정 작업", "2026-12-01", "2026-12-02", 0, me);

    assertThat(service.findMine(me, WEEK).wbsTasks()).extracting(t -> t.name() + ":" + t.progress() + ":" + t.spaceId())
      .containsExactly("이번 주에 끝남:41:" + portal, "다음 주까지:0:" + portal);
  }

  private void task(Long documentId, String name, String start, String end, double progress, Long assignee) {
    Long id = jdbcTemplate.queryForObject("insert into wbs_task (document_id, sort_order, name, start_date, end_date, progress, "
        + "created_by, updated_by, created_at, updated_at) values (?, 0, ?, ?::date, ?::date, ?, ?, ?, now(), now()) returning id",
      Long.class, documentId, name, start, end, progress, assignee, assignee);
    jdbcTemplate.update("insert into wbs_task_assignee (task_id, member_id) values (?, ?)", id, assignee);
  }

  @Test
  void findTeam_includesMembersWithoutReport_andCountsLastWeeksPlanFinished() {
    service.save(me, WEEK.minusWeeks(1), new WeeklyReportRequest(List.of(),
      List.of(item("API 설계", null), item("회귀 테스트", null)), null, true));
    service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("API 설계", 100), item("회귀 테스트", 80)), List.of(item("배포 정리", null)), "예산 품의 필요", true));

    TeamWeeklyReport team = service.findTeam(WEEK);

    TeamWeeklyReport.MemberReport mine = team.members().stream().filter(m -> m.memberId().equals(me)).findFirst().orElseThrow();
    assertThat(mine.status()).isEqualTo("SUBMITTED");
    assertThat(mine.previousPlanCount()).isEqualTo(2);
    // 100%로 마친 것만 지난주 계획 달성으로 셈
    assertThat(mine.previousPlanDone()).isEqualTo(1);
    assertThat(mine.issue()).isEqualTo("예산 품의 필요");
    TeamWeeklyReport.MemberReport others = team.members().stream().filter(m -> m.memberId().equals(other)).findFirst().orElseThrow();
    assertThat(others.status()).isEqualTo("NONE");
    assertThat(others.done()).isEmpty();
  }

  @Test
  void findTeam_keepsFormerMembersOnlyInWeeksTheyWrote_andMarksTheirState() {
    Long left = memberRepository.save(Member.create("퇴사자")).getId();
    Long paused = memberRepository.save(Member.create("휴직자")).getId();
    Long leftWithoutReport = memberRepository.save(Member.create("조용한 퇴사자")).getId();
    service.save(left, WEEK.minusWeeks(1), new WeeklyReportRequest(List.of(item("인수인계", 100)), List.of(), null, true));
    service.save(paused, WEEK.minusWeeks(1), new WeeklyReportRequest(List.of(item("자료 정리", 50)), List.of(), null, false));
    memberRepository.findById(left).orElseThrow().markDeleted(WEEK.minusDays(1));
    memberRepository.findById(leftWithoutReport).orElseThrow().markDeleted(WEEK.minusDays(1));
    memberRepository.findById(paused).orElseThrow().deactivate();
    memberRepository.flush();

    // 쓴 주에는 퇴사·비활성 표시와 함께 남음
    TeamWeeklyReport lastWeek = service.findTeam(WEEK.minusWeeks(1));
    assertThat(lastWeek.members()).extracting(m -> m.name() + ":" + m.memberState() + ":" + m.status())
      .contains("퇴사자:DELETED:SUBMITTED", "휴직자:INACTIVE:DRAFT", "나:ACTIVE:NONE")
      .noneMatch(s -> s.startsWith("조용한 퇴사자"));
    // 쓰지 않은 주에는 미제출로 잡지 않음
    assertThat(service.findTeam(WEEK).members()).extracting(TeamWeeklyReport.MemberReport::name)
      .containsExactlyInAnyOrder("나", "동료");
  }

  @Test
  void save_rejectsInvalidInput() {
    WeeklyReportRequest ok = new WeeklyReportRequest(List.of(item("일", 100)), List.of(), null, false);
    // 월요일이 아닌 날, 다다음 주
    assertThatThrownBy(() -> service.save(me, WEEK.plusDays(1), ok)).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.save(me, WEEK.plusWeeks(2), ok)).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("일", 101)), List.of(), null, false))).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("가".repeat(301), null)), List.of(), null, false))).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.save(me, WEEK, new WeeklyReportRequest(
      Collections.nCopies(31, item("일", null)), List.of(), null, false))).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.save(me, WEEK, new WeeklyReportRequest(
      List.of(new WeeklyReportItem(999_999L, "일", null)), List.of(), null, false))).isInstanceOf(BusinessException.class);
    // 다음 주 계획은 미리 쓸 수 있음
    assertThat(service.save(me, WEEK.plusWeeks(1), ok).status()).isEqualTo("DRAFT");
  }
}
