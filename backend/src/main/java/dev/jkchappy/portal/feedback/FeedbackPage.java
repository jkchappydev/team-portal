package dev.jkchappy.portal.feedback;

import java.util.List;

// 목록 한 쪽 (total: 전체 글 수)
public record FeedbackPage(List<FeedbackItem> items, long total) {
}
