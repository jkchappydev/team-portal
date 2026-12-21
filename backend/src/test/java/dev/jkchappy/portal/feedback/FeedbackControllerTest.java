package dev.jkchappy.portal.feedback;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(FeedbackController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  InternalTokenInterceptor.class})
class FeedbackControllerTest {

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private FeedbackService feedbackService;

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
  void list_passesPage() throws Exception {
    Instant at = Instant.parse("2026-12-21T01:00:00Z");
    when(feedbackService.list(1)).thenReturn(new FeedbackPage(List.of(
      new FeedbackItem(1L, "버그", "내용", 3L, "작성자", at, at, at, "관리자", List.of(new FeedbackImage(5L, 1L, "a.png")))), 21));

    mockMvc.perform(get("/api/feedback").param("page", "1").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.items[0].title").value("버그"))
      .andExpect(jsonPath("$.data.items[0].createdByName").value("작성자"))
      .andExpect(jsonPath("$.data.items[0].images[0].id").value(5))
      .andExpect(jsonPath("$.data.total").value(21));
  }

  @Test
  void create_requiresTitleAndContent() throws Exception {
    mockMvc.perform(multipart("/api/feedback").param("title", " ").param("content", "").with(loginAs(1L)))
      .andExpect(status().isBadRequest());
    verify(feedbackService, never()).create(any(), any(), any());
  }

  // 제목·내용과 이미지 여러 장을 multipart로 받음
  @Test
  void create_passesImages() throws Exception {
    Instant at = Instant.parse("2026-12-21T01:00:00Z");
    when(feedbackService.create(any(), any(), eq(1L))).thenReturn(
      new FeedbackItem(3L, "제목", "내용", 1L, "나", at, at, null, null, List.of()));

    mockMvc.perform(multipart("/api/feedback")
        .file(new MockMultipartFile("images", "a.png", "image/png", new byte[] {1}))
        .file(new MockMultipartFile("images", "b.png", "image/png", new byte[] {2}))
        .param("title", "제목").param("content", "내용").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data.id").value(3));
    verify(feedbackService).create(eq(new FeedbackRequest("제목", "내용")),
      org.mockito.ArgumentMatchers.argThat(files -> files != null && files.size() == 2), eq(1L));
  }

  @Test
  void markDone_requiresAdmin() throws Exception {
    doThrow(new BusinessException(ErrorCode.ADMIN_REQUIRED)).when(accountService).requireAdmin(2L);

    mockMvc.perform(patch("/api/feedback/1/done").with(loginAs(2L)).contentType(MediaType.APPLICATION_JSON).content("{\"done\":true}"))
      .andExpect(status().isForbidden());
    verify(feedbackService, never()).markDone(any(), anyBoolean(), any());
  }
}
