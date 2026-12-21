package dev.jkchappy.portal.feedback;

// 글에 첨부한 이미지 하나 (화면은 /api/feedback/images/{id}로 표시)
public record FeedbackImage(Long id, Long feedbackId, String name) {
}
