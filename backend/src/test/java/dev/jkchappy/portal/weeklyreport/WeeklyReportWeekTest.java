package dev.jkchappy.portal.weeklyreport;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class WeeklyReportWeekTest {

  @Test
  void reportWeekOf_followsScreenRule_saturdayIsLastWeek_sundayIsUpcomingWeek() {
    // 2026-11-30(월) ~ 12-06(일)
    assertThat(WeeklyReportService.reportWeekOf(LocalDate.of(2026, 11, 30))).isEqualTo(LocalDate.of(2026, 11, 30));
    assertThat(WeeklyReportService.reportWeekOf(LocalDate.of(2026, 12, 4))).isEqualTo(LocalDate.of(2026, 11, 30));
    assertThat(WeeklyReportService.reportWeekOf(LocalDate.of(2026, 12, 5))).isEqualTo(LocalDate.of(2026, 11, 30));
    assertThat(WeeklyReportService.reportWeekOf(LocalDate.of(2026, 12, 6))).isEqualTo(LocalDate.of(2026, 12, 7));
  }

  @Test
  void currentReportWeek_usesSeoulDate() {
    // UTC 12-05(토) 15:00 = 서울 12-06(일) 00:00 → 다가오는 주
    Clock sundayInSeoul = Clock.fixed(Instant.parse("2026-12-05T15:00:00Z"), ZoneOffset.UTC);
    assertThat(WeeklyReportService.currentReportWeek(sundayInSeoul)).isEqualTo(LocalDate.of(2026, 12, 7));
  }
}
