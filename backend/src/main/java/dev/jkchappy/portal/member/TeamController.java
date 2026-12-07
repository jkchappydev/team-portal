package dev.jkchappy.portal.member;

import dev.jkchappy.portal.common.ApiResponse;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// 고를 수 있는 팀 목록 (회원 정보 팀 선택, 상단 팀 전환)
@RestController
@RequestMapping("/api/teams")
@RequiredArgsConstructor
public class TeamController {

  private final TeamService teamService;

  // 활성 팀원만 조회 (다른 API와 같은 로그인 확인)
  @GetMapping
  public ApiResponse<List<String>> list(@CurrentUser Long userId) {
    return ApiResponse.ok(teamService.findAll());
  }

  // 팀별 하위 팀 (팀원 정보의 하위 팀 선택, 하위 팀이 없는 팀은 빈 목록)
  @GetMapping("/sub-teams")
  public ApiResponse<Map<String, List<String>>> subTeams(@CurrentUser Long userId) {
    return ApiResponse.ok(teamService.findSubTeams());
  }
}
