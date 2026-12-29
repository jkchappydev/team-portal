package dev.jkchappy.portal.attachment;

import dev.jkchappy.portal.attachment.dto.AttachmentResponse;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.document.dto.DocumentSummary;
import jakarta.validation.constraints.Min;
import dev.jkchappy.portal.member.CurrentUser;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequiredArgsConstructor
public class AttachmentController {

  private static final Duration IMAGE_CACHE = Duration.ofDays(30);

  private final AttachmentService attachmentService;
  private final FileNodeService fileNodeService;

  // 사이드바 트리에 파일 항목 올리기 (parentId 없으면 최상위, index 없으면 맨 아래)
  @PostMapping("/api/spaces/{spaceId}/files")
  public ApiResponse<DocumentSummary> uploadFileNode(@PathVariable Long spaceId,
    @RequestParam("file") MultipartFile file, @RequestParam(required = false) Long parentId,
    @RequestParam(required = false) @Min(0) Integer index, @CurrentUser Long userId) {
    return ApiResponse.ok(fileNodeService.upload(spaceId, parentId, index, file, userId));
  }

  @PostMapping("/api/documents/{documentId}/attachments")
  public ApiResponse<AttachmentResponse> upload(@PathVariable Long documentId,
    @RequestParam("file") MultipartFile file,
    @RequestParam(defaultValue = "false") boolean inline, @CurrentUser Long userId) {
    return ApiResponse.ok(attachmentService.upload(documentId, file, inline, userId));
  }

  @GetMapping("/api/documents/{documentId}/attachments")
  public ApiResponse<List<AttachmentResponse>> list(@PathVariable Long documentId) {
    return ApiResponse.ok(attachmentService.list(documentId));
  }

  // 이미지는 본문 표시를 위해 inline, 그 외는 한글 파일명을 유지한 다운로드
  // download=true면 이미지도 브라우저가 바로 저장하도록 attachment로 보냄 (본문 이미지 다운로드 버튼)
  @GetMapping("/api/attachments/{id}/download")
  public ResponseEntity<Resource> download(@PathVariable Long id,
    @RequestParam(defaultValue = "false") boolean download) {
    AttachmentService.Download file = attachmentService.download(id);
    Attachment attachment = file.attachment();
    String contentType = attachment.getContentType();
    // SVG는 스크립트를 포함할 수 있어 inline 대상에서 제외
    boolean image = contentType.startsWith("image/") && !contentType.startsWith("image/svg");
    ContentDisposition disposition = (image && !download
      ? ContentDisposition.inline() : ContentDisposition.attachment())
      .filename(attachment.getOriginalName(), StandardCharsets.UTF_8).build();
    ResponseEntity.BodyBuilder response = ResponseEntity.ok();
    // 첨부는 번호가 같으면 내용이 바뀌지 않으므로 본문에 보이는 이미지는 다시 받지 않게 함
    if (image && !download) response.cacheControl(CacheControl.maxAge(IMAGE_CACHE).cachePrivate().immutable());
    return response
      .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
      .header("X-Content-Type-Options", "nosniff")
      .contentType(MediaType.parseMediaType(contentType))
      .body(file.resource());
  }

  @DeleteMapping("/api/attachments/{id}")
  public ApiResponse<Void> delete(@PathVariable Long id, @CurrentUser Long userId) {
    attachmentService.delete(id);
    return ApiResponse.ok(null);
  }
}
