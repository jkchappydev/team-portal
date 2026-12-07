package dev.jkchappy.portal.seatchart;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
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
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(SeatChartController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  InternalTokenInterceptor.class})
class SeatChartControllerTest {

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private SeatChartService seatChartService;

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
  void info_isVisibleToEveryMember() throws Exception {
    when(seatChartService.find()).thenReturn(new SeatChartInfo(true, 1L, Instant.parse("2026-12-07T01:00:00Z"), "관리자"));

    mockMvc.perform(get("/api/seat-chart").with(loginAs(2L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.exists").value(true))
      .andExpect(jsonPath("$.data.updatedByName").value("관리자"));
  }

  @Test
  void upload_requiresAdmin() throws Exception {
    doThrow(new BusinessException(ErrorCode.ADMIN_REQUIRED)).when(accountService).requireAdmin(2L);
    MockMultipartFile file = new MockMultipartFile("file", "seat.png", "image/png", new byte[] {1});

    mockMvc.perform(multipart("/api/seat-chart").file(file).with(loginAs(2L))).andExpect(status().isForbidden());
    verify(seatChartService, never()).replace(any(), any());
  }

  @Test
  void upload_byAdmin_replacesChart() throws Exception {
    MockMultipartFile file = new MockMultipartFile("file", "seat.png", "image/png", new byte[] {1});
    when(seatChartService.replace(eq(1L), any())).thenReturn(new SeatChartInfo(true, 5L, Instant.parse("2026-12-07T01:00:00Z"), "관리자"));

    mockMvc.perform(multipart("/api/seat-chart").file(file).with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.version").value(5));
  }
}
