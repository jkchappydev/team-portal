package dev.jkchappy.portal.weeklyreport.dto;

// 보고 항목 한 줄: 프로젝트(없으면 null), 내용, 진행률(0~100, 계획 항목은 null),
// 연결된 페이지(오른쪽 목록에서 가져온 항목만, 없으면 null)
public record WeeklyReportItem(Long spaceId, String content, Integer progress, Long documentId) {
}
