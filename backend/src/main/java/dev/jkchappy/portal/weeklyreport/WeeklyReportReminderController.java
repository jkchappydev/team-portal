package dev.jkchappy.portal.weeklyreport;

import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportReminderResponse;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class WeeklyReportReminderController {

  private final WeeklyReportReminderService reminderService;

  // 미제출 팀원에게 작성 요청 알림 보내기 (관리자만)
  @PostMapping("/api/weekly-reports/reminders")
  public ApiResponse<Void> send(@CurrentUser Long userId, @RequestParam Long memberId,
    @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate week) {
    reminderService.send(userId, memberId, week);
    return ApiResponse.ok(null);
  }

  @GetMapping("/api/notifications/weekly-report")
  public ApiResponse<List<WeeklyReportReminderResponse>> unread(@CurrentUser Long userId) {
    return ApiResponse.ok(reminderService.findUnread(userId));
  }

  @PostMapping("/api/notifications/weekly-report/{id}/read")
  public ApiResponse<Void> read(@PathVariable Long id, @CurrentUser Long userId) {
    reminderService.markRead(userId, id);
    return ApiResponse.ok(null);
  }

  @PostMapping("/api/notifications/weekly-report/read-all")
  public ApiResponse<Void> readAll(@CurrentUser Long userId) {
    reminderService.markAllRead(userId);
    return ApiResponse.ok(null);
  }
}
