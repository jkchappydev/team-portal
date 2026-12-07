package dev.jkchappy.portal.seatchart;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

// 자리 배치도: 누구나 보고, 올리기·바꾸기·삭제는 관리자(개발자 포함)만
@RestController
@RequestMapping("/api/seat-chart")
@RequiredArgsConstructor
public class SeatChartController {

  private final SeatChartService seatChartService;
  private final AccountService accountService;

  @GetMapping
  public ApiResponse<SeatChartInfo> info(@CurrentUser Long userId) {
    return ApiResponse.ok(seatChartService.find());
  }

  // 주소에 이미지 버전이 들어 있어 하루 동안 브라우저 캐시 사용
  @GetMapping("/image")
  public ResponseEntity<Resource> image(@CurrentUser Long userId) {
    SeatChartService.Image image = seatChartService.loadImage();
    return ResponseEntity.ok()
      .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
      .header("X-Content-Type-Options", "nosniff")
      .contentType(MediaType.parseMediaType(image.contentType()))
      .body(image.resource());
  }

  @PostMapping
  public ApiResponse<SeatChartInfo> replace(@RequestParam("file") MultipartFile file, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(seatChartService.replace(userId, file));
  }

  @DeleteMapping
  public ApiResponse<SeatChartInfo> remove(@CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    seatChartService.remove();
    return ApiResponse.ok(seatChartService.find());
  }
}
