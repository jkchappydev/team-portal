package dev.jkchappy.portal.annualleave.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

// 연차를 쓴 하루와 종류 (예: 연차, 오전 반차), 그날 차감한 일수 (공가·기타는 0)
public record LeaveUsageDay(LocalDate date, String label, BigDecimal days) {
}
