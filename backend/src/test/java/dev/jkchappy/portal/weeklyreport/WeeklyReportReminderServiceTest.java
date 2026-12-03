package dev.jkchappy.portal.weeklyreport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.weeklyreport.dto.TeamWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportReminderResponse;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportRequest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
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
@Import({TestcontainersConfig.class, WeeklyReportService.class, WeeklyReportReminderService.class,
  WeeklyReportReminderServiceTest.FixedClock.class})
class WeeklyReportReminderServiceTest {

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
  private WeeklyReportReminderService reminders;

  @Autowired
  private WeeklyReportService reports;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  private Long admin;
  private Long member;

  @BeforeEach
  void setUp() {
    Member boss = Member.create("팀장");
    boss.grantAdmin();
    admin = memberRepository.save(boss).getId();
    member = memberRepository.save(Member.create("팀원")).getId();
  }

  private static WeeklyReportRequest submit() {
    return new WeeklyReportRequest(List.of(), List.of(), null, true);
  }

  private static ErrorCode codeOf(Throwable e) {
    return ((BusinessException) e).getErrorCode();
  }

  @Test
  void send_createsReminderShownToRecipient_andMarkedOnTeamReport() {
    reminders.send(admin, member, WEEK);

    List<WeeklyReportReminderResponse> mine = reminders.findUnread(member);
    assertThat(mine).hasSize(1);
    assertThat(mine.get(0).weekStart()).isEqualTo(WEEK);
    assertThat(mine.get(0).senderName()).isEqualTo("팀장");
    assertThat(reminders.findUnread(admin)).isEmpty();

    TeamWeeklyReport team = reports.findTeam(WEEK);
    assertThat(team.members()).filteredOn(m -> m.memberId().equals(member))
      .singleElement().satisfies(m -> {
        assertThat(m.remindedAt()).isEqualTo(NOW);
        assertThat(m.remindedToday()).isTrue();
      });
    assertThat(team.members()).filteredOn(m -> m.memberId().equals(admin))
      .singleElement().satisfies(m -> assertThat(m.remindedToday()).isFalse());
  }

  @Test
  void send_sameDayTwice_isRejected_butNextDayIsAllowed_keepingOnlyLatestUnread() {
    reminders.send(admin, member, WEEK);

    assertThatThrownBy(() -> reminders.send(admin, member, WEEK))
      .isInstanceOf(BusinessException.class)
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.WEEKLY_REMINDER_ALREADY_SENT));
    assertThat(memberReport(member).remindedToday()).isTrue();

    // 어제 보낸 것으로 바꾸면 오늘 다시 보낼 수 있음
    jdbcTemplate.update("update weekly_report_reminder set sent_on = sent_on - 1, created_at = created_at - interval '1 day'");
    assertThat(memberReport(member).remindedToday()).isFalse();
    assertThat(memberReport(member).remindedAt()).isEqualTo(NOW.minusSeconds(86_400));
    reminders.send(admin, member, WEEK);

    // 종에는 오늘 보낸 한 건만 남음
    assertThat(reminders.findUnread(member)).extracting(WeeklyReportReminderResponse::createdAt).containsExactly(NOW);
    assertThat(memberReport(member).remindedToday()).isTrue();
    assertThat(memberReport(member).remindedAt()).isEqualTo(NOW);
  }

  private TeamWeeklyReport.MemberReport memberReport(Long memberId) {
    return reports.findTeam(WEEK).members().stream().filter(m -> m.memberId().equals(memberId)).findFirst().orElseThrow();
  }

  @Test
  void send_rejectsNonAdmin_submittedReport_self_futureWeek_andUnknownMember() {
    assertThatThrownBy(() -> reminders.send(member, admin, WEEK))
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.ADMIN_REQUIRED));
    assertThatThrownBy(() -> reminders.send(admin, admin, WEEK))
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.INVALID_INPUT));
    assertThatThrownBy(() -> reminders.send(admin, member, WEEK.plusWeeks(1)))
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.INVALID_INPUT));
    assertThatThrownBy(() -> reminders.send(admin, 999_999L, WEEK))
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.NOT_FOUND));

    reports.save(member, WEEK, submit());
    assertThatThrownBy(() -> reminders.send(admin, member, WEEK))
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  @Test
  void send_toSelf_isAllowedOnlyForDeveloperAdmin() {
    Member dev = Member.create("개발자");
    dev.grantAdmin();
    dev.grantDeveloper();
    Long developer = memberRepository.save(dev).getId();

    reminders.send(developer, developer, WEEK);

    assertThat(reminders.findUnread(developer)).extracting(WeeklyReportReminderResponse::senderName).containsExactly("개발자");
  }

  @Test
  void submittingReport_clearsThatWeeksReminder() {
    reminders.send(admin, member, WEEK);
    reminders.send(admin, member, WEEK.minusWeeks(1));

    reports.save(member, WEEK, submit());

    assertThat(reminders.findUnread(member)).extracting(WeeklyReportReminderResponse::weekStart)
      .containsExactly(WEEK.minusWeeks(1));
  }

  @Test
  void markRead_andMarkAllRead_hideReminders_onlyForRecipient() {
    reminders.send(admin, member, WEEK);
    reminders.send(admin, member, WEEK.minusWeeks(1));
    assertThat(reminders.findUnread(member)).hasSize(2);
    Long first = reminders.findUnread(member).get(0).id();

    // 다른 사람의 알림은 확인 처리할 수 없음
    assertThatThrownBy(() -> reminders.markRead(admin, first))
      .satisfies(e -> assertThat(codeOf(e)).isEqualTo(ErrorCode.NOT_FOUND));

    reminders.markRead(member, first);
    assertThat(reminders.findUnread(member)).hasSize(1);
    reminders.markAllRead(member);
    assertThat(reminders.findUnread(member)).isEmpty();
  }

  @Test
  void findUnread_hidesRemindersOlderThanLookback() {
    reminders.send(admin, member, WEEK.minusWeeks(3));
    jdbcTemplate.update("update weekly_report_reminder set created_at = ?",
      Timestamp.from(NOW.minus(WeeklyReportReminderService.LOOKBACK).minusSeconds(1)));

    assertThat(reminders.findUnread(member)).isEmpty();
  }
}
