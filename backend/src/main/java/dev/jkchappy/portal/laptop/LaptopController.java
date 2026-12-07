package dev.jkchappy.portal.laptop;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.CurrentUser;
import jakarta.validation.Valid;
import java.time.Duration;
import java.time.Instant;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// 노트북 관리: 대여 기록은 누구나, 노트북 목록 변경은 관리자만
@RestController
@RequestMapping("/api/laptops")
@RequiredArgsConstructor
public class LaptopController {

  // 한 번에 조회할 수 있는 최대 기간
  static final Duration MAX_RANGE = Duration.ofDays(400);

  private final LaptopService laptopService;
  private final AccountService accountService;

  @GetMapping
  public ApiResponse<List<LaptopItem>> laptops(@CurrentUser Long userId) {
    return ApiResponse.ok(laptopService.laptops());
  }

  @PostMapping
  public ApiResponse<List<LaptopItem>> createLaptop(@Valid @RequestBody LaptopRequest request, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(laptopService.createLaptop(request));
  }

  @PutMapping("/{id}")
  public ApiResponse<List<LaptopItem>> updateLaptop(@PathVariable Long id, @Valid @RequestBody LaptopRequest request,
    @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(laptopService.updateLaptop(id, request));
  }

  @DeleteMapping("/{id}")
  public ApiResponse<List<LaptopItem>> deleteLaptop(@PathVariable Long id, @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(laptopService.deleteLaptop(id));
  }

  @PatchMapping("/{id}/position")
  public ApiResponse<List<LaptopItem>> moveLaptop(@PathVariable Long id, @Valid @RequestBody LaptopMoveRequest request,
    @CurrentUser Long userId) {
    accountService.requireAdmin(userId);
    return ApiResponse.ok(laptopService.moveLaptop(id, request.index()));
  }

  // from~to와 겹치는 대여 기록
  @GetMapping("/loans")
  public ApiResponse<List<LoanItem>> loans(@RequestParam Instant from, @RequestParam Instant to, @CurrentUser Long userId) {
    if (!to.isAfter(from) || Duration.between(from, to).compareTo(MAX_RANGE) > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "조회 기간이 올바르지 않습니다.");
    }
    return ApiResponse.ok(laptopService.loans(from, to));
  }

  @PostMapping("/loans")
  public ApiResponse<LoanItem> createLoan(@Valid @RequestBody LoanRequest request, @CurrentUser Long userId) {
    return ApiResponse.ok(laptopService.createLoan(request, userId));
  }

  @PutMapping("/loans/{id}")
  public ApiResponse<LoanItem> updateLoan(@PathVariable Long id, @Valid @RequestBody LoanRequest request, @CurrentUser Long userId) {
    return ApiResponse.ok(laptopService.updateLoan(id, request, userId));
  }

  @DeleteMapping("/loans/{id}")
  public ApiResponse<Void> deleteLoan(@PathVariable Long id, @CurrentUser Long userId) {
    laptopService.deleteLoan(id, userId);
    return ApiResponse.ok(null);
  }

  @PostMapping("/loans/{id}/return")
  public ApiResponse<LoanItem> toggleReturned(@PathVariable Long id, @CurrentUser Long userId) {
    return ApiResponse.ok(laptopService.toggleReturned(id));
  }
}
