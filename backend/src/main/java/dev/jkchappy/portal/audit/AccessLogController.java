package dev.jkchappy.portal.audit;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.audit.dto.AccessLogPage;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// 접근 기록 조회 (개발자 전용)
@RestController
@RequestMapping("/api/admin/access-logs")
@RequiredArgsConstructor
public class AccessLogController {

  private final AccountService accounts;
  private final AccessLogQueryService queries;

  @GetMapping
  public ApiResponse<AccessLogPage> search(@CurrentUser Long userId,
    @RequestParam(defaultValue = "7") int days,
    @RequestParam(required = false) AccessEvent event,
    @RequestParam(defaultValue = "false") boolean warningOnly,
    @RequestParam(required = false) Long memberId,
    @RequestParam(required = false) String keyword,
    @RequestParam(defaultValue = "0") int page) {
    accounts.requireDeveloper(userId);
    return ApiResponse.ok(queries.search(new AccessLogQueryService.Search(days, event, warningOnly, memberId, keyword, page)));
  }
}
