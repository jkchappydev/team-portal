package dev.jkchappy.portal.team;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// 팀 관리 화면 API (관리자·개발자만), 바꾼 뒤에는 최신 목록을 돌려줌
@RestController
@RequestMapping("/api/admin/teams")
@RequiredArgsConstructor
public class TeamAdminController {

  private final TeamAdminService teamAdminService;
  private final AccountService accountService;

  @GetMapping
  public ApiResponse<List<TeamAdminItem>> list(@CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(teamAdminService.list());
  }

  @PatchMapping("/department")
  public ApiResponse<String> renameDepartment(@Valid @RequestBody TeamNameRequest request, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(teamAdminService.renameDepartment(request.name()));
  }

  @PostMapping
  public ApiResponse<List<TeamAdminItem>> create(@Valid @RequestBody TeamNameRequest request, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.createTeam(request.name());
    return ApiResponse.ok(teamAdminService.list());
  }

  @PatchMapping("/{id}")
  public ApiResponse<List<TeamAdminItem>> rename(@PathVariable Long id, @Valid @RequestBody TeamNameRequest request, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.renameTeam(id, request.name());
    return ApiResponse.ok(teamAdminService.list());
  }

  @DeleteMapping("/{id}")
  public ApiResponse<List<TeamAdminItem>> delete(@PathVariable Long id, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.deleteTeam(id);
    return ApiResponse.ok(teamAdminService.list());
  }

  @PatchMapping("/{id}/position")
  public ApiResponse<List<TeamAdminItem>> move(@PathVariable Long id, @Valid @RequestBody TeamMoveRequest request, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.moveTeam(id, request.index());
    return ApiResponse.ok(teamAdminService.list());
  }

  @PostMapping("/{teamId}/sub-teams")
  public ApiResponse<List<TeamAdminItem>> createSubTeam(@PathVariable Long teamId, @Valid @RequestBody TeamNameRequest request,
    @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.createSubTeam(teamId, request.name());
    return ApiResponse.ok(teamAdminService.list());
  }

  @PatchMapping("/sub-teams/{id}")
  public ApiResponse<List<TeamAdminItem>> renameSubTeam(@PathVariable Long id, @Valid @RequestBody TeamNameRequest request,
    @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.renameSubTeam(id, request.name());
    return ApiResponse.ok(teamAdminService.list());
  }

  @DeleteMapping("/sub-teams/{id}")
  public ApiResponse<List<TeamAdminItem>> deleteSubTeam(@PathVariable Long id, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.deleteSubTeam(id);
    return ApiResponse.ok(teamAdminService.list());
  }

  @PatchMapping("/sub-teams/{id}/position")
  public ApiResponse<List<TeamAdminItem>> moveSubTeam(@PathVariable Long id, @Valid @RequestBody TeamMoveRequest request,
    @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    teamAdminService.moveSubTeam(id, request.index());
    return ApiResponse.ok(teamAdminService.list());
  }
}
