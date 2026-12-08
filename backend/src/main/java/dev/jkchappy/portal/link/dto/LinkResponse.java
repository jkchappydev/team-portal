package dev.jkchappy.portal.link.dto;

import dev.jkchappy.portal.link.SidebarLink;

// icon: 이모지 (없으면 null)
// hasAccountInfo: 계정 정보가 있는지만 알림 (내용은 목록에 싣지 않고 팝업·수정 창을 열 때 따로 조회)
public record LinkResponse(Long id, String title, String url, String icon, boolean hasAccountInfo) {

  public static LinkResponse from(SidebarLink link) {
    return new LinkResponse(link.getId(), link.getTitle(), link.getUrl(), link.getIcon(), link.getAccountInfo() != null);
  }
}
