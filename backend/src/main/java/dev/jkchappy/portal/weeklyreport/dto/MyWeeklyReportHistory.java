package dev.jkchappy.portal.weeklyreport.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

// 나의 업무: 한 해(year)에 내가 쓴 주간 업무를 최근 주부터, years는 보고가 있는 해 전체(최근부터, 연도 선택용)
public record MyWeeklyReportHistory(int year, List<Integer> years, List<Entry> reports) {

  public record Entry(LocalDate weekStart, String status, Instant submittedAt, Instant updatedAt,
    List<WeeklyReportItem> done, List<WeeklyReportItem> plan, String issue) {
  }
}
