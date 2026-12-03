package dev.jkchappy.portal.weeklyreport.dto;

import java.time.Instant;
import java.time.LocalDate;

// 받은 주간보고 작성 요청 알림 한 건 (weekStart: 작성할 주의 월요일)
public record WeeklyReportReminderResponse(Long id, LocalDate weekStart, String senderName, Instant createdAt) {
}
