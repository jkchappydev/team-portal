package dev.jkchappy.portal.weeklyreport.dto;

import java.util.List;

// 내 보고 저장 (submit이 true면 제출, false면 임시 저장)
public record WeeklyReportRequest(List<WeeklyReportItem> done, List<WeeklyReportItem> plan, String issue, boolean submit) {
}
