package dev.jkchappy.portal.laptop;

import java.time.Instant;
import java.time.LocalDate;

// 대여 한 건 (memberName·memberJobRank: 담당자 이름·직책, returnedOn: 반납한 날, 반납 전이면 null)
public record LoanItem(Long id, Long laptopId, String laptopName, Instant startsAt, Instant endsAt, String purpose,
  String organization, Long memberId, String memberName, String memberJobRank, LocalDate returnedOn, String note, Long createdBy, Instant createdAt) {
}
