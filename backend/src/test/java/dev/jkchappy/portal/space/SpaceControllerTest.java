package dev.jkchappy.portal.space;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.jkchappy.portal.common.GlobalExceptionHandler;
import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.support.ControllerTestSecurity;
import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.Mockito.lenient;
import static org.mockito.ArgumentMatchers.anyString;
import org.junit.jupiter.api.BeforeEach;
import dev.jkchappy.portal.common.WebConfig;
import dev.jkchappy.portal.member.CurrentUserArgumentResolver;
import dev.jkchappy.portal.member.MemberService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(SpaceController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  dev.jkchappy.portal.document.InternalTokenInterceptor.class})
class SpaceControllerTest {
  @MockitoBean
  private AccountService accountService;

  @BeforeEach
  void stubAuthenticatedMember() {
    lenient().when(accountService.requireActiveMemberId(anyString())).thenAnswer(invocation ->
      Long.parseLong(invocation.<String>getArgument(0).substring("test-sub-".length())));
  }


  @Autowired
  private MockMvc mockMvc;

  @MockitoBean
  private SpaceService spaceService;

  @MockitoBean
  private MemberService memberService;

  // 화면은 한글 팀 이름을 URL 인코딩해 머리글로 보내고, 서버는 되돌린 이름으로 조회
  @Test
  void listSpaces_decodesEncodedTeamHeader() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/spaces")
        .with(loginAs(1L))
        .header("X-Portal-Team", "%EC%9A%B4%EC%98%81%ED%8C%80"))
      .andExpect(status().isOk());
    org.mockito.Mockito.verify(spaceService).findAll(1L, "운영팀");
  }

  // 머리글이 없으면 본인 팀 기준(null)으로 조회
  @Test
  void listSpaces_withoutTeamHeader_passesNull() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/spaces").with(loginAs(1L)))
      .andExpect(status().isOk());
    org.mockito.Mockito.verify(spaceService).findAll(1L, null);
  }

  // 공유된 프로젝트는 로그인한 본인과 보는 팀으로 조회하고, 경로가 프로젝트 id로 해석되지 않음
  @Test
  void sharedSpaces_decodesTeamHeader() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/spaces/shared")
        .with(loginAs(1L))
        .header("X-Portal-Team", "%EC%9A%B4%EC%98%81%ED%8C%80"))
      .andExpect(status().isOk());
    org.mockito.Mockito.verify(spaceService).findShared(1L, "운영팀");
  }

  // 프로젝트 하나 조회
  @Test
  void getSpace_returnsOne() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/spaces/7").with(loginAs(1L)))
      .andExpect(status().isOk());
    org.mockito.Mockito.verify(spaceService).findOne(7L);
  }

  // 잘못된 인코딩은 입력 오류
  @Test
  void listSpaces_withBrokenTeamHeader_returns400() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/spaces")
        .with(loginAs(1L))
        .header("X-Portal-Team", "%E"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  // 사이드바 "+ 새 페이지"는 이름 없이 바로 만들고 화면에서 이름을 입력
  @Test
  void createSpace_withoutName_isAccepted() throws Exception {
    mockMvc.perform(post("/api/spaces")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{}"))
      .andExpect(status().isOk());
  }

  @Test
  void createSpace_tooLongName_returns400() throws Exception {
    mockMvc.perform(post("/api/spaces")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"name\":\"" + "가".repeat(101) + "\"}"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  // 사이드바 "+ 새로 만들기"에서 고른 종류(페이지)를 그대로 서비스에 넘김
  @Test
  void createSpace_withPageKind_passesKind() throws Exception {
    mockMvc.perform(post("/api/spaces")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"kind\":\"PAGE\"}"))
      .andExpect(status().isOk());

    org.mockito.Mockito.verify(spaceService).create(
      org.mockito.ArgumentMatchers.argThat(r -> r.kind() == SpaceKind.PAGE), org.mockito.ArgumentMatchers.eq(1L), org.mockito.ArgumentMatchers.isNull());
  }

  // 사이드바에서 다른 구분 칸으로 끌어 놓으면 구분과 위치를 함께 넘김
  @Test
  void moveSpace_withSection_passesSection() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/spaces/5/position")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"index\":1,\"section\":\"EXTERNAL\"}"))
      .andExpect(status().isOk());

    org.mockito.Mockito.verify(spaceService).move(5L, 1, SpaceSection.EXTERNAL);
  }

  @Test
  void createSpace_unknownKind_returns400() throws Exception {
    mockMvc.perform(post("/api/spaces")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"kind\":\"FOLDER\"}"))
      .andExpect(status().isBadRequest());
  }

  @Test
  void updateSpace_blankName_returns400() throws Exception {
    mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/spaces/5")
        .with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"name\":\"  \"}"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.error.code").value("INVALID_INPUT"));
  }

  @Test
  void createSpace_withoutUser_returns401() throws Exception {
    mockMvc.perform(post("/api/spaces")
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"name\":\"개발\"}"))
      .andExpect(status().isUnauthorized());
  }
}
