package dev.jkchappy.portal.weeklyreport.dto;

import dev.jkchappy.portal.member.JobRank;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

// 모아보기: 한 주의 팀원별 보고 (보고가 없는 팀원도 NONE으로 포함)
public record TeamWeeklyReport(LocalDate weekStart, List<MemberReport> members) {

  // previousPlanCount·previousPlanDone: 지난주 계획 수와 그중 이번 주에 100%로 마친 수 (지난주 계획이 없으면 0, 0)
  // remindedAt: 그 주에 마지막으로 작성 요청 알림을 보낸 시각 (보내지 않았으면 null)
  // remindedToday: 오늘(서울 기준) 이미 보내 내일까지 다시 보낼 수 없는지
  public record MemberReport(Long memberId, String name, JobRank jobRank, String status, Instant submittedAt,
    List<WeeklyReportItem> done, List<WeeklyReportItem> plan, String issue,
    int previousPlanCount, int previousPlanDone, Instant remindedAt, boolean remindedToday) {
  }
}
