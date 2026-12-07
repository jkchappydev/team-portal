package dev.jkchappy.portal.laptop;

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
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(LaptopController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  InternalTokenInterceptor.class})
class LaptopControllerTest {

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private LaptopService laptopService;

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
  void loans_returnsPeriod_andRejectsTooLongRange() throws Exception {
    when(laptopService.loans(Instant.parse("2026-12-01T00:00:00Z"), Instant.parse("2027-01-01T00:00:00Z"))).thenReturn(List.of(
      new LoanItem(1L, 2L, "그램 1", Instant.parse("2026-12-08T01:00:00Z"), Instant.parse("2026-12-08T03:00:00Z"), "회의", "기획1팀",
        3L, "담당자", "SENIOR", null, null, 3L, Instant.parse("2026-12-07T01:00:00Z"))));

    mockMvc.perform(get("/api/laptops/loans").param("from", "2026-12-01T00:00:00Z").param("to", "2027-01-01T00:00:00Z").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data[0].laptopName").value("그램 1"))
      .andExpect(jsonPath("$.data[0].memberName").value("담당자"));
    mockMvc.perform(get("/api/laptops/loans").param("from", "2020-01-01T00:00:00Z").param("to", "2027-01-01T00:00:00Z").with(loginAs(1L)))
      .andExpect(status().isBadRequest());
  }

  @Test
  void createLoan_requiresPurpose() throws Exception {
    mockMvc.perform(post("/api/laptops/loans").with(loginAs(1L)).contentType(MediaType.APPLICATION_JSON)
        .content("{\"laptopId\":1,\"startsAt\":\"2026-12-08T01:00:00Z\",\"endsAt\":\"2026-12-08T03:00:00Z\",\"purpose\":\" \"}"))
      .andExpect(status().isBadRequest());
    verify(laptopService, never()).createLoan(any(), eq(1L));
  }

  @Test
  void createLaptop_requiresAdmin() throws Exception {
    doThrow(new BusinessException(ErrorCode.ADMIN_REQUIRED)).when(accountService).requireAdmin(2L);

    mockMvc.perform(post("/api/laptops").with(loginAs(2L)).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"새 노트북\"}"))
      .andExpect(status().isForbidden());
    verify(laptopService, never()).createLaptop(any());
  }
}
