package dev.jkchappy.portal.link;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.GlobalExceptionHandler;
import dev.jkchappy.portal.common.WebConfig;
import dev.jkchappy.portal.member.CurrentUserArgumentResolver;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.support.ControllerTestSecurity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(SidebarLinkController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  dev.jkchappy.portal.document.InternalTokenInterceptor.class})
class SidebarLinkControllerTest {

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private SidebarLinkService linkService;

  @MockitoBean
  private MemberService memberService;

  @MockitoBean
  private LinkAccountAccessLimiter accountAccessLimiter;

  @MockitoBean
  private dev.jkchappy.portal.audit.AccessLogService accessLogs;

  @Autowired
  private MockMvc mockMvc;

  @BeforeEach
  void stubAuthenticatedMember() {
    lenient().when(accountService.requireActiveMemberId(anyString())).thenAnswer(invocation ->
      Long.parseLong(invocation.<String>getArgument(0).substring("test-sub-".length())));
  }

  @Test
  void list_withoutUser_returns401() throws Exception {
    mockMvc.perform(get("/api/links")).andExpect(status().isUnauthorized());
  }

  @Test
  void create_blankUrl_returns400() throws Exception {
    mockMvc.perform(post("/api/links")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"url\":\"  \"}"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  // 제목은 필수
  @Test
  void create_blankTitle_returns400() throws Exception {
    mockMvc.perform(post("/api/links")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"url\":\"https://figma.com\",\"title\":\" \"}"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  // 계정 정보는 2000자까지
  @Test
  void create_tooLongAccountInfo_returns400() throws Exception {
    mockMvc.perform(post("/api/links")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"url\":\"https://figma.com\",\"title\":\"피그마\",\"accountInfo\":\"" + "a".repeat(2001) + "\"}"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  @Test
  void update_blankUrl_returns400() throws Exception {
    mockMvc.perform(put("/api/links/1")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"url\":\" \",\"title\":\"사내 위키\"}"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  @Test
  void move_negativeIndex_returns400() throws Exception {
    mockMvc.perform(patch("/api/links/1/position")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"index\":-1}"))
      .andExpect(status().isBadRequest());
  }

  // 계정 정보는 링크별 조회로만 내려줌 (보고 있는 팀을 함께 넘김)
  @Test
  void account_returnsDecryptedInfo() throws Exception {
    org.mockito.Mockito.when(linkService.findAccountInfo(3L, 1L, "운영팀"))
      .thenReturn(new dev.jkchappy.portal.link.dto.LinkAccountResponse("아이디 admin"));

    mockMvc.perform(get("/api/links/3/account")
        .with(loginAs(1L))
        .header("X-Portal-Team", java.net.URLEncoder.encode("운영팀", java.nio.charset.StandardCharsets.UTF_8)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.accountInfo").value("아이디 admin"));
    org.mockito.Mockito.verify(accessLogs).record(dev.jkchappy.portal.audit.AccessEvent.LINK_ACCOUNT_VIEW, 1L, null, "link:3", null);
  }

  @Test
  void account_withoutUser_returns401() throws Exception {
    mockMvc.perform(get("/api/links/3/account")).andExpect(status().isUnauthorized());
  }

  // 조회 한도를 넘으면 429이고 계정 정보는 꺼내지 않음
  @Test
  void account_overLimit_returns429() throws Exception {
    org.mockito.Mockito.doThrow(new dev.jkchappy.portal.common.BusinessException(dev.jkchappy.portal.common.ErrorCode.TOO_MANY_REQUESTS))
      .when(accountAccessLimiter).acquire(1L);

    mockMvc.perform(get("/api/links/3/account").with(loginAs(1L)))
      .andExpect(status().isTooManyRequests())
      .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
    org.mockito.Mockito.verifyNoInteractions(linkService);
    org.mockito.Mockito.verify(accessLogs).record(dev.jkchappy.portal.audit.AccessEvent.LINK_ACCOUNT_LIMITED, 1L, null, "link:3", null);
  }
}
