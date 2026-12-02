package dev.jkchappy.portal.weeklyreport.dto;

// 이번 주에 내가 마지막으로 수정한 페이지 (한 일에 가져오기용)
public record EditedPage(Long id, String title, String icon, Long spaceId) {
}
