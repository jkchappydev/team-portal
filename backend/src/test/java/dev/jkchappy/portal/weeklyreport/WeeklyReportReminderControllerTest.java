package dev.jkchappy.portal.weeklyreport;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.common.GlobalExceptionHandler;
import dev.jkchappy.portal.common.WebConfig;
import dev.jkchappy.portal.document.InternalTokenInterceptor;
import dev.jkchappy.portal.member.CurrentUserArgumentResolver;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.support.ControllerTestSecurity;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportReminderResponse;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(WeeklyReportReminderController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  InternalTokenInterceptor.class})
class WeeklyReportReminderControllerTest {

  static final LocalDate WEEK = LocalDate.of(2026, 11, 30);

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private WeeklyReportReminderService reminderService;

  @MockitoBean
  private MemberService memberService;

  @Autowired
  private MockMvc mockMvc;

  @BeforeEach
  void stubAuthenticatedMember() {
    lenient().when(accountService.requireActiveMemberId(anyString())).thenAnswer(invocation ->
      Long.parseLong(invocation.<String>getArgument(0).substring("test-sub-".length())));
  }

  @Test
  void send_passesSenderTargetAndWeek() throws Exception {
    mockMvc.perform(post("/api/weekly-reports/reminders").param("memberId", "2").param("week", "2026-11-30")
        .with(loginAs(1L)))
      .andExpect(status().isOk());

    verify(reminderService).send(1L, 2L, WEEK);
  }

  @Test
  void send_byNonAdmin_returns403_andTwice_returns409() throws Exception {
    doThrow(new BusinessException(ErrorCode.ADMIN_REQUIRED)).when(reminderService).send(3L, 2L, WEEK);
    doThrow(new BusinessException(ErrorCode.WEEKLY_REMINDER_ALREADY_SENT)).when(reminderService).send(1L, 2L, WEEK);

    mockMvc.perform(post("/api/weekly-reports/reminders").param("memberId", "2").param("week", "2026-11-30")
        .with(loginAs(3L)))
      .andExpect(status().isForbidden());
    mockMvc.perform(post("/api/weekly-reports/reminders").param("memberId", "2").param("week", "2026-11-30")
        .with(loginAs(1L)))
      .andExpect(status().isConflict());
  }

  @Test
  void unread_returnsMyReminders() throws Exception {
    when(reminderService.findUnread(2L)).thenReturn(List.of(
      new WeeklyReportReminderResponse(7L, WEEK, "팀장", Instant.parse("2026-12-02T03:00:00Z"))));

    mockMvc.perform(get("/api/notifications/weekly-report").with(loginAs(2L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data[0].weekStart").value("2026-11-30"))
      .andExpect(jsonPath("$.data[0].senderName").value("팀장"));
  }

  @Test
  void read_andReadAll_markForCurrentUser() throws Exception {
    mockMvc.perform(post("/api/notifications/weekly-report/7/read").with(loginAs(2L))).andExpect(status().isOk());
    mockMvc.perform(post("/api/notifications/weekly-report/read-all").with(loginAs(2L))).andExpect(status().isOk());

    verify(reminderService).markRead(2L, 7L);
    verify(reminderService).markAllRead(2L);
  }

  @Test
  void withoutUser_returns401() throws Exception {
    mockMvc.perform(get("/api/notifications/weekly-report")).andExpect(status().isUnauthorized());
  }
}
