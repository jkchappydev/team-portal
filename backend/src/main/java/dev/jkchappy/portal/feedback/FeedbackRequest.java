package dev.jkchappy.portal.feedback;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// 글 등록·수정 입력
public record FeedbackRequest(
  @NotBlank(message = "제목을 입력해 주세요.") @Size(max = 200, message = "제목은 200자 이하로 입력해 주세요.") String title,
  @NotBlank(message = "내용을 입력해 주세요.") @Size(max = 5000, message = "내용은 5000자 이하로 입력해 주세요.") String content) {
}
