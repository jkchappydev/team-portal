package dev.jkchappy.portal.feedback;

import java.time.Instant;
import java.util.List;

// 버그·건의 글 하나 (images: 첨부 이미지 순서대로, doneAt: 관리자가 완료 표시한 시각, 완료 전이면 null)
public record FeedbackItem(Long id, String title, String content, Long createdBy, String createdByName,
  Instant createdAt, Instant updatedAt, Instant doneAt, String doneByName, List<FeedbackImage> images) {

  public boolean done() {
    return doneAt != null;
  }

  FeedbackItem withImages(List<FeedbackImage> attached) {
    return new FeedbackItem(id, title, content, createdBy, createdByName, createdAt, updatedAt, doneAt, doneByName, attached);
  }
}
