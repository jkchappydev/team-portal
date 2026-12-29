package dev.jkchappy.portal.audit;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.audit.dto.AccessLogPage;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.common.GlobalExceptionHandler;
import dev.jkchappy.portal.common.WebConfig;
import dev.jkchappy.portal.member.CurrentUserArgumentResolver;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.support.ControllerTestSecurity;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AccessLogController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  dev.jkchappy.portal.document.InternalTokenInterceptor.class})
class AccessLogControllerTest {

  @MockitoBean private AccountService accountService;
  @MockitoBean private MemberService memberService;
  @MockitoBean private AccessLogQueryService queries;
  @Autowired private MockMvc mockMvc;

  @BeforeEach
  void stubAuthenticatedMember() {
    lenient().when(accountService.requireActiveMemberId(anyString())).thenAnswer(invocation ->
      Long.parseLong(invocation.<String>getArgument(0).substring("test-sub-".length())));
  }

  // 개발자가 아니면 (관리자여도) 403, 조회하지 않음
  @Test
  void search_nonDeveloper_returns403() throws Exception {
    doThrow(new BusinessException(ErrorCode.FORBIDDEN)).when(accountService).requireDeveloper(2L);

    mockMvc.perform(get("/api/admin/access-logs").with(loginAs(2L)))
      .andExpect(status().isForbidden())
      .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
    verifyNoInteractions(queries);
  }

  // 조건을 그대로 넘김 (기본 기간 7일, 첫 쪽)
  @Test
  void search_developer_passesConditions() throws Exception {
    var expected = new AccessLogQueryService.Search(30, AccessEvent.LOGIN_DENIED, true, 5L, "gmail", 2);
    when(queries.search(expected)).thenReturn(new AccessLogPage(List.of(), 2, 3, 120));

    mockMvc.perform(get("/api/admin/access-logs").with(loginAs(1L))
        .param("days", "30").param("event", "LOGIN_DENIED").param("warningOnly", "true")
        .param("memberId", "5").param("keyword", "gmail").param("page", "2"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.totalCount").value(120));
    verify(accountService).requireDeveloper(1L);
  }

  @Test
  void search_withoutUser_returns401() throws Exception {
    mockMvc.perform(get("/api/admin/access-logs")).andExpect(status().isUnauthorized());
  }
}
