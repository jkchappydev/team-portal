package dev.jkchappy.portal.document;

// 공유된 프로젝트 목록에 필요한 페이지 값 (본문 제외)
public interface SharedDocumentRow {

  Long getId();

  Long getSpaceId();

  Long getParentId();

  String getTitle();

  String getIcon();

  String getKind();
}
