package dev.jkchappy.portal.weeklyreport;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import dev.jkchappy.portal.member.TeamService;
import dev.jkchappy.portal.support.ControllerTestSecurity;
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.TeamWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportItem;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(WeeklyReportController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  InternalTokenInterceptor.class})
class WeeklyReportControllerTest {

  static final LocalDate WEEK = LocalDate.of(2026, 11, 30);

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private WeeklyReportService weeklyReportService;

  @MockitoBean
  private MemberService memberService;

  @MockitoBean
  private TeamService teamService;

  @Autowired
  private MockMvc mockMvc;

  @BeforeEach
  void stubAuthenticatedMember() {
    lenient().when(accountService.requireActiveMemberId(anyString())).thenAnswer(invocation ->
      Long.parseLong(invocation.<String>getArgument(0).substring("test-sub-".length())));
  }

  private static MyWeeklyReport empty() {
    return new MyWeeklyReport(WEEK, "NONE", null, null, List.of(), List.of(), null, List.of(), List.of(), List.of());
  }

  @Test
  void mine_returnsCurrentUsersReport() throws Exception {
    when(weeklyReportService.findMine(1L, WEEK)).thenReturn(empty());

    mockMvc.perform(get("/api/weekly-reports/me").param("week", "2026-11-30").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.status").value("NONE"));
  }

  @Test
  void save_passesBodyToService() throws Exception {
    when(weeklyReportService.save(eq(1L), eq(WEEK), any())).thenReturn(new MyWeeklyReport(WEEK, "SUBMITTED", null, null,
      List.of(new WeeklyReportItem(3L, "편집기 수정", 100, null)), List.of(), null, List.of(), List.of(), List.of()));

    mockMvc.perform(put("/api/weekly-reports/me").param("week", "2026-11-30").with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"done\":[{\"spaceId\":3,\"content\":\"편집기 수정\",\"progress\":100}],\"plan\":[],\"issue\":null,\"submit\":true}"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.done[0].content").value("편집기 수정"));
  }

  @Test
  void save_invalidInput_returns400() throws Exception {
    when(weeklyReportService.save(eq(1L), any(), any())).thenThrow(new BusinessException(ErrorCode.INVALID_INPUT));

    mockMvc.perform(put("/api/weekly-reports/me").param("week", "2026-12-01").with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON).content("{\"done\":[],\"plan\":[],\"submit\":false}"))
      .andExpect(status().isBadRequest());
  }

  @Test
  void team_returnsWeekReports() throws Exception {
    when(teamService.resolve(any(), any())).thenReturn("개발팀");
    when(weeklyReportService.findTeam(WEEK, "개발팀")).thenReturn(new TeamWeeklyReport(WEEK, List.of()));

    mockMvc.perform(get("/api/weekly-reports").param("week", "2026-11-30").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.weekStart").value("2026-11-30"));
  }

  @Test
  void withoutUser_returns401() throws Exception {
    mockMvc.perform(get("/api/weekly-reports").param("week", "2026-11-30")).andExpect(status().isUnauthorized());
  }
}
