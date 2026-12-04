package dev.jkchappy.portal.notification;

import dev.jkchappy.portal.common.ApiResponse;
import org.springframework.web.bind.annotation.RequestHeader;
import dev.jkchappy.portal.common.TeamHeader;
import dev.jkchappy.portal.notification.dto.DocumentUpdateResponse;
import dev.jkchappy.portal.member.CurrentUser;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class DocumentUpdateController {

  private final DocumentUpdateService documentUpdateService;
  private final DocumentBlockChangeService documentBlockChangeService;

  @GetMapping("/api/notifications/document-updates")
  public ApiResponse<List<DocumentUpdateResponse>> unread(@CurrentUser Long userId, @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    return ApiResponse.ok(documentUpdateService.findUnread(userId, TeamHeader.decode(team)));
  }

  @PostMapping("/api/notifications/document-updates/read-all")
  public ApiResponse<Void> readAll(@CurrentUser Long userId, @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    documentUpdateService.markAllRead(userId, TeamHeader.decode(team));
    return ApiResponse.ok(null);
  }

  @PostMapping("/api/documents/{id}/read")
  public ApiResponse<Void> read(@PathVariable Long id, @CurrentUser Long userId) {
    documentUpdateService.markRead(userId, id);
    return ApiResponse.ok(null);
  }

  // 마지막으로 확인한 뒤 다른 사람이 바꾼 블록 ID (수정 알림에서 들어갈 때 확인 처리 전에 조회)
  @GetMapping("/api/documents/{id}/unread-changes")
  public ApiResponse<List<String>> unreadChanges(@PathVariable Long id, @CurrentUser Long userId) {
    return ApiResponse.ok(documentBlockChangeService.findUnreadChangedBlockIds(userId, id));
  }

  // 읽음 여부와 상관없이 마지막으로 고친 무렵 바뀐 블록 ID (메인 최근 수정된 게시글에서 들어갈 때 조회)
  @GetMapping("/api/documents/{id}/recent-changes")
  public ApiResponse<List<String>> recentChanges(@PathVariable Long id) {
    return ApiResponse.ok(documentBlockChangeService.findRecentChangedBlockIds(id));
  }
}
