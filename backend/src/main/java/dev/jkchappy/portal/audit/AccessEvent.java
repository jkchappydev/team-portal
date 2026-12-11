package dev.jkchappy.portal.audit;

// 접근 기록 종류
public enum AccessEvent {
  LOGIN_SUCCESS,
  // 회사 계정이 아니라 막은 로그인
  LOGIN_DENIED,
  // 구글 인증 오류 등으로 실패한 로그인
  LOGIN_FAILURE,
  LOGOUT,
  LINK_ACCOUNT_VIEW,
  // 링크 계정 정보 조회 횟수 한도 초과
  LINK_ACCOUNT_LIMITED,
  // 다른 브라우저에서 쓴 세션이라 끊음 (쿠키 탈취 의심)
  SESSION_REJECTED
}
