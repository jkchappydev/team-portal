package dev.jkchappy.portal.weeklyreport.dto;

// 이번 주 기간에 걸친 내 담당 일정(WBS) 작업 (한 일에 가져오기용, 진행률은 정수로 반올림)
public record MyWbsTask(Long id, String name, int progress, Long documentId, Long spaceId) {
}
