package dev.jkchappy.portal.feedback;

import jakarta.validation.constraints.NotNull;

// 완료 표시 (false면 완료 취소)
public record FeedbackDoneRequest(@NotNull Boolean done) {
}
