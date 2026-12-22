package dev.jkchappy.portal.space;

import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import dev.jkchappy.portal.space.dto.SpacePositionRequest;
import dev.jkchappy.portal.space.dto.SpaceCreateRequest;
import dev.jkchappy.portal.space.dto.SpaceRequest;
import dev.jkchappy.portal.space.dto.SpaceResponse;
import dev.jkchappy.portal.space.dto.SharedItemResponse;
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
import dev.jkchappy.portal.common.TeamHeader;
import org.springframework.web.bind.annotation.RequestHeader;

@RestController
@RequestMapping("/api/spaces")
@RequiredArgsConstructor
public class SpaceController {

  private final SpaceService spaceService;

  @GetMapping
  public ApiResponse<List<SpaceResponse>> list(@CurrentUser Long userId, @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(spaceService.findAll(userId, TeamHeader.decode(team)));
  }

  // 다른 팀이 이 팀 팀원을 담당자로 지정한 프로젝트·페이지 (사이드바 공유된 프로젝트)
  @GetMapping("/shared")
  public ApiResponse<List<SharedItemResponse>> shared(@CurrentUser Long userId,
    @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(spaceService.findShared(userId, TeamHeader.decode(team)));
  }

  @GetMapping("/{id}")
  public ApiResponse<SpaceResponse> get(@PathVariable Long id) {
    return ApiResponse.ok(spaceService.findOne(id));
  }

  @PostMapping
  public ApiResponse<SpaceResponse> create(
    @Valid @RequestBody SpaceCreateRequest request, @CurrentUser Long userId,
    @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(spaceService.create(request, userId, TeamHeader.decode(team)));
  }

  @PatchMapping("/{id}")
  public ApiResponse<SpaceResponse> update(
    @PathVariable Long id, @Valid @RequestBody SpaceRequest request, @CurrentUser Long userId) {
    return ApiResponse.ok(spaceService.update(id, request));
  }

  // 사이드바에서 끌어 옮긴 최상위 페이지 순서 변경
  @PatchMapping("/{id}/position")
  public ApiResponse<Void> move(@PathVariable Long id, @Valid @RequestBody SpacePositionRequest request,
    @CurrentUser Long userId) {
    spaceService.move(id, request.index(), request.section());
    return ApiResponse.ok(null);
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Void> delete(@PathVariable Long id, @CurrentUser Long userId) {
    spaceService.delete(id);
    return ApiResponse.ok(null);
  }

  @PostMapping("/{id}/restore")
  public ApiResponse<Void> restore(@PathVariable Long id, @CurrentUser Long userId) {
    spaceService.restore(id);
    return ApiResponse.ok(null);
  }
}
