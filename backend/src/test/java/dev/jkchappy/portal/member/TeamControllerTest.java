package dev.jkchappy.portal.member;

import static dev.jkchappy.portal.support.ControllerTestSecurity.loginAs;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.GlobalExceptionHandler;
import dev.jkchappy.portal.common.WebConfig;
import dev.jkchappy.portal.support.ControllerTestSecurity;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(TeamController.class)
@Import({ControllerTestSecurity.class, GlobalExceptionHandler.class, WebConfig.class, CurrentUserArgumentResolver.class,
  dev.jkchappy.portal.document.InternalTokenInterceptor.class})
class TeamControllerTest {

  @MockitoBean
  private AccountService accountService;

  @MockitoBean
  private TeamService teamService;

  @MockitoBean
  private MemberService memberService;

  @MockitoBean
  private dev.jkchappy.portal.team.TeamAdminService teamAdminService;

  @Autowired
  private MockMvc mockMvc;

  @BeforeEach
  void stubAuthenticatedMember() {
    lenient().when(accountService.requireActiveMemberId(anyString())).thenAnswer(invocation ->
      Long.parseLong(invocation.<String>getArgument(0).substring("test-sub-".length())));
  }

  @Test
  void list_withoutUser_returns401() throws Exception {
    mockMvc.perform(get("/api/teams")).andExpect(status().isUnauthorized());
  }

  @Test
  void department_returnsName() throws Exception {
    when(teamAdminService.departmentName()).thenReturn("문화콘텐츠사업부");

    mockMvc.perform(get("/api/teams/department").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data").value("문화콘텐츠사업부"));
  }

  @Test
  void list_returnsTeams() throws Exception {
    when(teamService.findAll()).thenReturn(List.of("개발팀", "신설팀"));

    mockMvc.perform(get("/api/teams").with(loginAs(1L)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.data[0]").value("개발팀"))
      .andExpect(jsonPath("$.data[1]").value("신설팀"));
  }
}
