package dev.jkchappy.portal.common;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

// 화면에서 고른 팀 공간을 알리는 요청 머리글
// 브라우저는 머리글 값에 한글을 넣을 수 없어 화면은 URL 인코딩(encodeURIComponent)으로 보내고 여기서 되돌림
public final class TeamHeader {

  public static final String NAME = "X-Portal-Team";

  private TeamHeader() {
  }

  // 비어 있으면 null (본인 팀 기준), 잘못된 인코딩은 입력 오류
  public static String decode(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return URLDecoder.decode(raw, StandardCharsets.UTF_8);
    } catch (IllegalArgumentException e) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "팀 이름을 읽을 수 없습니다.");
    }
  }
}
