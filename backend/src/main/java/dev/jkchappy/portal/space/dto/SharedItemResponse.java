package dev.jkchappy.portal.space.dto;

// 사이드바 공유된 프로젝트 한 줄: 다른 팀 프로젝트(home: 본문 페이지)나 그 안의 페이지, team은 원래 팀
public record SharedItemResponse(Long documentId, String title, String icon, String documentKind, boolean home,
  String team, SpaceResponse space) {
}
