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
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReportHistory;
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
    me = memberRepository.save(teamMember("나")).getId();
    other = memberRepository.save(teamMember("동료")).getId();
    portal = spaceRepository.save(Space.create("팀 포털", null, me)).getId();
  }

  private static final String TEAM = "개발팀";

  private static Member teamMember(String name) {
    Member member = Member.create(name);
    member.changeTeam(TEAM);
    return member;
  }

  private WeeklyReportItem item(String content, Integer progress) {
    return new WeeklyReportItem(portal, content, progress, null);
  }

  // 오른쪽 목록에서 가져온 항목은 연결된 페이지를 저장해 조회 화면에서 이동, 없는 페이지는 거절
  @Test
  void save_keepsLinkedDocument_andRejectsMissingOne() {
    Long page = documentRepository.saveAndFlush(Document.create(portal, "요구사항", me)).getId();
    MyWeeklyReport saved = service.save(me, WEEK, new WeeklyReportRequest(
      List.of(new WeeklyReportItem(portal, "요구사항", 50, page)), List.of(new WeeklyReportItem(portal, "후속", 10, page)), null, false));

    assertThat(saved.done()).containsExactly(new WeeklyReportItem(portal, "요구사항", 50, page));
    // 계획 항목은 진행률만 버리고 연결은 유지
    assertThat(saved.plan()).containsExactly(new WeeklyReportItem(portal, "후속", null, page));
    assertThatThrownBy(() -> service.save(me, WEEK, new WeeklyReportRequest(
      List.of(new WeeklyReportItem(portal, "일", null, 999_999L)), List.of(), null, false))).isInstanceOf(BusinessException.class);
  }

  // 페이지 제목을 그대로 적은 항목은 페이지 제목이 바뀌면 새 제목으로, 고쳐 적은 항목은 적은 그대로
  @Test
  void read_followsRenamedPageTitle_onlyWhenItemWasTheTitle() {
    Long page = documentRepository.saveAndFlush(Document.create(portal, "전자책 서비스 재개", me)).getId();
    service.save(me, WEEK, new WeeklyReportRequest(List.of(
      new WeeklyReportItem(portal, "전자책 서비스 재개", 50, page),
      new WeeklyReportItem(portal, "전자책 서비스 재개 - 기획 완료", 100, page)), List.of(), null, false));
    jdbcTemplate.update("update document set title = ? where id = ?", "전자책 서비스 재개 2차", page);

    assertThat(service.findMine(me, WEEK).done()).extracting(WeeklyReportItem::content)
      .containsExactly("전자책 서비스 재개 2차", "전자책 서비스 재개 - 기획 완료");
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
    assertThat(draft.plan()).containsExactly(new WeeklyReportItem(portal, "API 설계", null, null));
    assertThat(draft.issue()).isNull();

    MyWeeklyReport submitted = service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("편집기 수정", 100)), List.of(), "서버 증설 필요", true));
    assertThat(submitted.status()).isEqualTo("SUBMITTED");
    assertThat(submitted.submittedAt()).isEqualTo(NOW);
    assertThat(submitted.done()).hasSize(1);

    // 제출한 뒤 임시 저장해도 제출 상태 유지
    assertThat(service.save(me, WEEK, new WeeklyReportRequest(List.of(item("편집기 수정", 100)), List.of(), null, false)).status())
      .isEqualTo("SUBMITTED");
  }

  @Test
  void findMine_showsLastWeeksDoneItems_andPagesIEditedThisWeek() {
    // 지난주 진행 사항은 지난주 보고의 이번 주 진행 사항 (다음 주 진행 예정 사항은 넣지 않음)
    service.save(me, WEEK.minusWeeks(1), new WeeklyReportRequest(List.of(item("DRM 교체", 100)), List.of(item("API 설계", null)), null, true));
    Long page = documentRepository.saveAndFlush(Document.create(portal, "요구사항", me)).getId();
    Long oldPage = documentRepository.saveAndFlush(Document.create(portal, "지난 문서", me)).getId();
    Long othersPage = documentRepository.saveAndFlush(Document.create(portal, "남의 문서", other)).getId();
    jdbcTemplate.update("update document set updated_at = ?, updated_by = ? where id = ?", Timestamp.from(NOW), me, page);
    jdbcTemplate.update("update document set updated_at = ?, updated_by = ? where id = ?",
      Timestamp.from(Instant.parse("2026-11-29T10:00:00Z")), me, oldPage);
    jdbcTemplate.update("update document set updated_at = ?, updated_by = ? where id = ?", Timestamp.from(NOW), other, othersPage);

    MyWeeklyReport mine = service.findMine(me, WEEK);

    assertThat(mine.status()).isEqualTo("NONE");
    assertThat(mine.previousDone()).extracting(WeeklyReportItem::content).containsExactly("DRM 교체");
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

    TeamWeeklyReport team = service.findTeam(WEEK, TEAM);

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
  void findTeam_showsDeletedMembersUntilTheWeekTheyLeft_andInactiveOnlyWhenTheyWrote() {
    Long left = memberRepository.save(teamMember("퇴사자")).getId();
    Long paused = memberRepository.save(teamMember("휴직자")).getId();
    service.save(paused, WEEK.minusWeeks(1), new WeeklyReportRequest(List.of(item("자료 정리", 50)), List.of(), null, false));
    // 퇴사 처리한 날: 이번 주 일요일 (그 주 월~일에 속함)
    memberRepository.findById(left).orElseThrow().markDeleted(WEEK.plusDays(6));
    memberRepository.findById(paused).orElseThrow().deactivate();
    memberRepository.flush();

    // 퇴사한 주와 그 전 주에는 쓰지 않았어도 일반 팀원처럼 미제출로 나옴
    assertThat(service.findTeam(WEEK, TEAM).members()).extracting(m -> m.name() + ":" + m.memberState() + ":" + m.status())
      .containsExactlyInAnyOrder("나:ACTIVE:NONE", "동료:ACTIVE:NONE", "퇴사자:DELETED:NONE");
    assertThat(service.findTeam(WEEK.minusWeeks(1), TEAM).members()).extracting(TeamWeeklyReport.MemberReport::name)
      .containsExactlyInAnyOrder("나", "동료", "퇴사자", "휴직자");
    // 다음 주부터는 나오지 않음
    assertThat(service.findTeam(WEEK.plusWeeks(1), TEAM).members()).extracting(TeamWeeklyReport.MemberReport::name)
      .containsExactlyInAnyOrder("나", "동료");
  }

  // 모아보기는 볼 팀의 팀원만, 팀이 정해지지 않으면 아무도 나오지 않음
  @Test
  void findTeam_showsOnlyMembersOfThatTeam() {
    Member planner = Member.create("기획자");
    planner.changeTeam("기획팀");
    memberRepository.save(planner);
    memberRepository.save(Member.create("팀 없음"));

    assertThat(service.findTeam(WEEK, TEAM).members()).extracting(TeamWeeklyReport.MemberReport::name)
      .containsExactlyInAnyOrder("나", "동료");
    assertThat(service.findTeam(WEEK, "기획팀").members()).extracting(TeamWeeklyReport.MemberReport::name)
      .containsExactly("기획자");
    assertThat(service.findTeam(WEEK, null).members()).isEmpty();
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
      List.of(new WeeklyReportItem(999_999L, "일", null, null)), List.of(), null, false))).isInstanceOf(BusinessException.class);
    // 한 일·계획·이슈를 모두 비우면(빈 줄·공백만 포함) 저장하지 않고, 보고도 만들지 않음
    assertThatThrownBy(() -> service.save(me, WEEK, new WeeklyReportRequest(
      List.of(item("  ", 50)), List.of(item("", null)), "   ", true)))
      .isInstanceOf(BusinessException.class).hasMessage("작성한 내용이 없습니다.");
    assertThat(service.findMine(me, WEEK).status()).isEqualTo("NONE");
    // 이슈만 적어도 저장할 수 있음
    assertThat(service.save(me, WEEK, new WeeklyReportRequest(List.of(), List.of(), "서버 증설 필요", true)).status())
      .isEqualTo("SUBMITTED");
    // 저장한 보고의 내용을 모두 지우고 저장하면 보고가 지워져 미작성으로 돌아감
    MyWeeklyReport cleared = service.save(me, WEEK, new WeeklyReportRequest(List.of(item(" ", null)), List.of(), "", true));
    assertThat(cleared.status()).isEqualTo("NONE");
    assertThat(cleared.submittedAt()).isNull();
    assertThat(service.findTeam(WEEK, TEAM).members()).filteredOn(m -> m.memberId().equals(me))
      .extracting(TeamWeeklyReport.MemberReport::status).containsExactly("NONE");
    // 다음 주 계획은 미리 쓸 수 있음
    assertThat(service.save(me, WEEK.plusWeeks(1), ok).status()).isEqualTo("DRAFT");
  }

  @Test
  void 나의_업무는_내_보고만_한_해씩_최근_주부터_보여준다() {
    // WEEK(2026-11-30)부터 2주 간격으로 거꾸로 30개 → 2026년 24개, 2025년 6개
    for (int i = 0; i < 30; i++) {
      service.save(me, WEEK.minusWeeks(i * 2L), new WeeklyReportRequest(List.of(item("일 " + i, 100)), List.of(), null, false));
    }
    service.save(other, WEEK, new WeeklyReportRequest(List.of(item("동료 일", 100)), List.of(), null, false));

    // 연도를 안 주면 보고가 있는 가장 최근 해
    MyWeeklyReportHistory latest = service.findMyHistory(me, null);
    assertThat(latest.year()).isEqualTo(2026);
    assertThat(latest.years()).containsExactly(2026, 2025);
    assertThat(latest.reports()).hasSize(24);
    assertThat(latest.reports().get(0).weekStart()).isEqualTo(WEEK);
    assertThat(latest.reports().get(0).done()).extracting(WeeklyReportItem::content).containsExactly("일 0");
    assertThat(latest.reports()).allSatisfy(r -> assertThat(r.weekStart().getYear()).isEqualTo(2026));

    MyWeeklyReportHistory before = service.findMyHistory(me, 2025);
    assertThat(before.year()).isEqualTo(2025);
    assertThat(before.reports()).hasSize(6);
    assertThat(before.reports().get(0).weekStart()).isEqualTo(WEEK.minusWeeks(48));

    // 보고가 없는 사람은 빈 목록
    assertThat(service.findMyHistory(other, 2025).reports()).isEmpty();
  }
}
