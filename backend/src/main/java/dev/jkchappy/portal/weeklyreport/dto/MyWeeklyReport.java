package dev.jkchappy.portal.weeklyreport.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

// 내 보고 화면: 이번 주 보고(없으면 빈 보고), 지난주 진행 사항(지난주 보고의 이번 주 진행 사항), 이번 주 내 일정(WBS) 작업, 이번 주 수정한 페이지
// status: NONE(아직 저장 안 함) · DRAFT(임시 저장) · SUBMITTED(제출)
public record MyWeeklyReport(LocalDate weekStart, String status, Instant submittedAt, Instant updatedAt,
  List<WeeklyReportItem> done, List<WeeklyReportItem> plan, String issue,
  List<WeeklyReportItem> previousDone, List<MyWbsTask> wbsTasks, List<EditedPage> editedPages) {
}
