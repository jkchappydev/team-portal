package dev.jkchappy.portal.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

class CurrentUserArgumentResolverTest {
  private final AccountService accounts = mock(AccountService.class);
  private final CurrentUserArgumentResolver resolver = new CurrentUserArgumentResolver(accounts);

  @AfterEach
  void clear() { SecurityContextHolder.clearContext(); }

  @Test
  void noAuthenticationIsRejected() {
    assertThatThrownBy(() -> resolver.resolveArgument(null, null, null, null))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.UNAUTHENTICATED));
  }

  @Test
  void subjectIsResolvedToActiveMember() {
    OidcUser user = mock(OidcUser.class);
    when(user.getSubject()).thenReturn("subject");
    when(accounts.requireActiveMemberId("subject")).thenReturn(3L);
    SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken(user, null));
    assertThat(resolver.resolveArgument(null, null, null, null)).isEqualTo(3L);
  }

  // 인증 필터가 확인한 팀원 번호가 있으면 다시 조회하지 않음
  @Test
  void memberVerifiedByFilterIsReused() {
    SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken(mock(OidcUser.class), null));
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setAttribute(CurrentUserArgumentResolver.VERIFIED_MEMBER_ID, 7L);

    assertThat(resolver.resolveArgument(null, null, new ServletWebRequest(request), null)).isEqualTo(7L);
    verifyNoInteractions(accounts);
  }

  // 속성이 있어도 로그인하지 않은 요청은 거부
  @Test
  void verifiedMemberWithoutAuthenticationIsRejected() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setAttribute(CurrentUserArgumentResolver.VERIFIED_MEMBER_ID, 7L);

    assertThatThrownBy(() -> resolver.resolveArgument(null, null, new ServletWebRequest(request), null))
      .isInstanceOf(BusinessException.class);
  }
}
