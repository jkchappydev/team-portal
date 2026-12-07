package dev.jkchappy.portal.team;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(TeamAdminController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  InternalTokenInterceptor.class})
class TeamAdminControllerTest {

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private TeamAdminService teamAdminService;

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
  void list_byAdmin() throws Exception {
    when(teamAdminService.list()).thenReturn(List.of(new TeamAdminItem(1L, "개발팀", 8,
      List.of(new TeamAdminItem.SubTeam(2L, "문화플랫폼사업팀", 0)))));

    mockMvc.perform(get("/api/admin/teams").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data[0].name").value("개발팀"))
      .andExpect(jsonPath("$.data[0].subTeams[0].name").value("문화플랫폼사업팀"));
  }

  @Test
  void renameDepartment_byAdmin() throws Exception {
    when(teamAdminService.renameDepartment("콘텐츠본부")).thenReturn("콘텐츠본부");

    mockMvc.perform(patch("/api/admin/teams/department").with(loginAs(1L))
        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"콘텐츠본부\"}"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data").value("콘텐츠본부"));
  }

  @Test
  void create_requiresAdmin() throws Exception {
    doThrow(new BusinessException(ErrorCode.ADMIN_REQUIRED)).when(accountService).requireAdmin(2L);

    mockMvc.perform(post("/api/admin/teams").with(loginAs(2L))
        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"신설팀\"}"))
      .andExpect(status().isForbidden());
    verify(teamAdminService, never()).createTeam(anyString());
  }
}
