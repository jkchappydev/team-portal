package dev.jkchappy.portal.weeklyreport.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

// 나의 업무: 내가 쓴 주간 업무를 최근 주부터, nextBefore가 있으면 그 주 이전을 더 볼 수 있음
public record MyWeeklyReportHistory(List<Entry> reports, LocalDate nextBefore) {

  public record Entry(LocalDate weekStart, String status, Instant submittedAt, Instant updatedAt,
    List<WeeklyReportItem> done, List<WeeklyReportItem> plan, String issue) {
  }
}
