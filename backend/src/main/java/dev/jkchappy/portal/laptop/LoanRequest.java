package dev.jkchappy.portal.laptop;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

// 대여 예약 (memberId: 담당자, 비우면 등록한 사람)
public record LoanRequest(@NotNull Long laptopId, @NotNull Instant startsAt, @NotNull Instant endsAt,
  @NotBlank @Size(max = 200) String purpose, @Size(max = 100) String organization, Long memberId, @Size(max = 500) String note) {
}
