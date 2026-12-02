package dev.jkchappy.portal.weeklyreport.dto;

import dev.jkchappy.portal.member.JobRank;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

// 모아보기: 한 주의 팀원별 보고 (보고가 없는 팀원도 NONE으로 포함)
public record TeamWeeklyReport(LocalDate weekStart, List<MemberReport> members) {

  // previousPlanCount·previousPlanDone: 지난주 계획 수와 그중 이번 주에 100%로 마친 수 (지난주 계획이 없으면 0, 0)
  public record MemberReport(Long memberId, String name, JobRank jobRank, String status, Instant submittedAt,
    List<WeeklyReportItem> done, List<WeeklyReportItem> plan, String issue,
    int previousPlanCount, int previousPlanDone) {
  }
}
