package dev.jkchappy.portal.link;

import dev.jkchappy.portal.audit.AccessEvent;
import dev.jkchappy.portal.audit.AccessLogService;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.link.dto.LinkAccountResponse;
import dev.jkchappy.portal.link.dto.LinkPositionRequest;
import dev.jkchappy.portal.link.dto.LinkRequest;
import dev.jkchappy.portal.link.dto.LinkResponse;
import dev.jkchappy.portal.member.CurrentUser;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import dev.jkchappy.portal.common.TeamHeader;
import org.springframework.web.bind.annotation.RequestHeader;

// 사이드바 링크 (팀원 모두가 같은 목록을 보고 추가·수정)
@RestController
@RequestMapping("/api/links")
@RequiredArgsConstructor
public class SidebarLinkController {

  private final SidebarLinkService linkService;
  private final LinkAccountAccessLimiter accountAccessLimiter;
  private final AccessLogService accessLogs;

  @GetMapping
  public ApiResponse<List<LinkResponse>> list(@CurrentUser Long userId, @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(linkService.findAll(userId, TeamHeader.decode(team)));
  }

  @PostMapping
  public ApiResponse<LinkResponse> create(@Valid @RequestBody LinkRequest request, @CurrentUser Long userId,
    @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(linkService.create(request, userId, TeamHeader.decode(team)));
  }

  // 링크 수정 (제목·주소·아이콘·계정 정보)
  @PutMapping("/{id}")
  public ApiResponse<LinkResponse> update(@PathVariable Long id, @Valid @RequestBody LinkRequest request,
    @CurrentUser Long userId, @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(linkService.update(id, request, userId, TeamHeader.decode(team)));
  }

  // 사이드바에서 끌어 옮긴 링크 순서 변경
  @PatchMapping("/{id}/position")
  public ApiResponse<Void> move(@PathVariable Long id, @Valid @RequestBody LinkPositionRequest request,
    @CurrentUser Long userId, @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    linkService.move(id, request.index(), userId, TeamHeader.decode(team));
    return ApiResponse.ok(null);
  }

  // 링크 하나의 계정 정보 (목록에는 싣지 않고 팝업·수정 창을 열 때 조회)
  @GetMapping("/{id}/account")
  // 누가 어느 링크의 계정 정보를 열었는지 남기고, 짧은 시간에 몰아서 여는 것은 막음
  public ApiResponse<LinkAccountResponse> account(@PathVariable Long id, @CurrentUser Long userId,
    @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    String target = "link:" + id;
    try {
      accountAccessLimiter.acquire(userId);
    } catch (BusinessException e) {
      accessLogs.record(AccessEvent.LINK_ACCOUNT_LIMITED, userId, null, target, null);
      throw e;
    }
    try {
      LinkAccountResponse account = linkService.findAccountInfo(id, userId, TeamHeader.decode(team));
      accessLogs.record(AccessEvent.LINK_ACCOUNT_VIEW, userId, null, target, null);
      return ApiResponse.ok(account);
    } catch (BusinessException e) {
      // 다른 팀·없는 링크를 열려 한 것도 남김
      accessLogs.record(AccessEvent.LINK_ACCOUNT_VIEW, userId, null, target, "거부: " + e.getErrorCode());
      throw e;
    }
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Void> delete(@PathVariable Long id, @CurrentUser Long userId,
    @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    linkService.delete(id, userId, TeamHeader.decode(team));
    return ApiResponse.ok(null);
  }
}
