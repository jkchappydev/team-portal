package dev.jkchappy.portal.document;

import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.document.dto.CollabContentRequest;
import dev.jkchappy.portal.document.dto.ScheduleScanRequest;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.collab.CollabTicketService;
import dev.jkchappy.portal.notification.DocumentBlockChangeService;
import dev.jkchappy.portal.notification.DocumentMentionService;
import jakarta.validation.Valid;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

// 협업 서버 전용 내부 API
@RestController
@RequestMapping("/internal")
@RequiredArgsConstructor
public class InternalCollabController {

  private final DocumentService documentService;
  private final MemberService memberService;
  private final CollabTicketService tickets;
  private final DocumentMentionService documentMentionService;
  private final DocumentBlockChangeService documentBlockChangeService;
  private final ScheduleReferenceService scheduleReferenceService;

  // 문서가 살아 있고 사용자가 활성일 때만 접속 허용
  @GetMapping("/collab/authorize")
  public ApiResponse<Map<String, Object>> authorize(
    @RequestParam Long documentId, @RequestParam String ticket) {
    Long userId = tickets.consume(ticket).orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHENTICATED));
    documentService.getLiveDocument(documentId);
    return ApiResponse.ok(Map.of("userId", userId, "userName", memberService.getActiveMember(userId).getName()));
  }

  @GetMapping("/documents/{id}/content")
  public ApiResponse<Map<String, String>> getContent(@PathVariable Long id) {
    return ApiResponse.ok(stateBody(documentService.getLiveDocument(id).getContentState()));
  }

  @PutMapping("/documents/{id}/content")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void putContent(@PathVariable Long id, @Valid @RequestBody CollabContentRequest request) {
    // 잘못된 Base64는 400으로 처리
    byte[] state;
    try {
      state = Base64.getDecoder().decode(request.state());
    } catch (IllegalArgumentException e) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "state가 올바른 Base64 형식이 아닙니다.");
    }
    documentService.saveContent(id, state, request.plainText(), request.updatedBy());
    // 본문의 @언급을 담당 언급 알림 대상으로 기록
    documentMentionService.sync(id, request.mentionedMemberIds(), request.updatedBy());
    // 바뀐 블록의 수정 시각·수정자 기록 (수정 알림에서 바뀐 위치 표시용)
    documentBlockChangeService.record(id, request.blockChanges(), request.removedBlockIds());
    // 본문이 쓰는 일정 기록 (어느 본문에서도 쓰이지 않는 일정을 나중에 정리)
    scheduleReferenceService.sync(id, request.scheduleIds());
  }

  // 일정 블록을 확인하지 않은 본문 ID (afterId 다음부터)
  @GetMapping("/schedule-scans")
  public ApiResponse<List<Long>> pendingScheduleScans(@RequestParam(defaultValue = "0") long afterId,
    @RequestParam(defaultValue = "100") int limit) {
    return ApiResponse.ok(scheduleReferenceService.findPendingScans(afterId, Math.clamp(limit, 1, 500)));
  }

  // 확인할 본문 (휴지통에 있는 페이지 포함)
  @GetMapping("/schedule-scans/{id}")
  public ApiResponse<Map<String, String>> scheduleScanContent(@PathVariable Long id) {
    return ApiResponse.ok(stateBody(scheduleReferenceService.findContentState(id)));
  }

  @PutMapping("/schedule-scans/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void completeScheduleScan(@PathVariable Long id, @Valid @RequestBody ScheduleScanRequest request) {
    scheduleReferenceService.completeScan(id, request.scheduleIds());
  }

  // 아직 본문이 없으면 null
  private static Map<String, String> stateBody(byte[] state) {
    Map<String, String> body = new HashMap<>();
    body.put("state", state == null ? null : Base64.getEncoder().encodeToString(state));
    return body;
  }
}
