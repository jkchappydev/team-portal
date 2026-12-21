package dev.jkchappy.portal.feedback;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

// 버그 및 건의 게시판: 조회·등록은 누구나, 수정·삭제는 작성자만, 완료 표시는 관리자만
@RestController
@RequestMapping("/api/feedback")
@RequiredArgsConstructor
public class FeedbackController {

  private final FeedbackService feedbackService;
  private final AccountService accountService;

  @GetMapping
  public ApiResponse<FeedbackPage> list(@RequestParam(defaultValue = "0") int page, @CurrentUser Long userId) {
    return ApiResponse.ok(feedbackService.list(page));
  }

  @GetMapping("/{id}")
  public ApiResponse<FeedbackItem> get(@PathVariable Long id, @CurrentUser Long userId) {
    return ApiResponse.ok(feedbackService.get(id));
  }

  // 제목·내용과 이미지 여러 장(images)을 multipart로 받음
  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public ApiResponse<FeedbackItem> create(@Valid @ModelAttribute FeedbackRequest request,
    @RequestParam(value = "images", required = false) List<MultipartFile> images, @CurrentUser Long userId) {
    return ApiResponse.ok(feedbackService.create(request, images, userId));
  }

  // keepImageIds: 남길 기존 이미지, images: 새로 붙일 이미지
  @PutMapping(value = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public ApiResponse<FeedbackItem> update(@PathVariable Long id, @Valid @ModelAttribute FeedbackRequest request,
    @RequestParam(value = "keepImageIds", required = false) List<Long> keepImageIds,
    @RequestParam(value = "images", required = false) List<MultipartFile> images, @CurrentUser Long userId) {
    return ApiResponse.ok(feedbackService.update(id, request, keepImageIds, images, userId));
  }

  // 첨부 이미지 (같은 ID의 이미지는 바뀌지 않아 하루 동안 브라우저 캐시 사용)
  @GetMapping("/images/{imageId}")
  public ResponseEntity<Resource> image(@PathVariable Long imageId, @CurrentUser Long userId) {
    FeedbackService.ImageFile image = feedbackService.loadImage(imageId);
    return ResponseEntity.ok()
      .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
      .header("X-Content-Type-Options", "nosniff")
      .contentType(MediaType.parseMediaType(image.contentType()))
      .body(image.resource());
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Void> delete(@PathVariable Long id, @CurrentUser Long userId) {
    feedbackService.delete(id, userId);
    return ApiResponse.ok(null);
  }

  @PatchMapping("/{id}/done")
  public ApiResponse<FeedbackItem> markDone(@PathVariable Long id, @Valid @RequestBody FeedbackDoneRequest request,
    @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(feedbackService.markDone(id, request.done(), userId));
  }
}
