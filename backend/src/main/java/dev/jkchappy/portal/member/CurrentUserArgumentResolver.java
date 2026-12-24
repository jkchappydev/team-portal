package dev.jkchappy.portal.member;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.account.AccountService;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import lombok.RequiredArgsConstructor;
import org.springframework.core.MethodParameter;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

@Component
@RequiredArgsConstructor
public class CurrentUserArgumentResolver implements HandlerMethodArgumentResolver {

  // 인증 필터가 이 요청에서 이미 확인한 팀원 번호를 담는 요청 속성
  public static final String VERIFIED_MEMBER_ID = "portal.verifiedMemberId";

  private final AccountService accountService;

  @Override
  public boolean supportsParameter(MethodParameter parameter) {
    return parameter.hasParameterAnnotation(CurrentUser.class)
      && Long.class.equals(parameter.getParameterType());
  }

  @Override
  public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
    NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !(authentication.getPrincipal() instanceof OidcUser user)) {
      throw new BusinessException(ErrorCode.UNAUTHENTICATED);
    }
    // 필터에서 확인한 값이 있으면 계정·팀원을 다시 조회하지 않음
    Object verified = webRequest == null ? null
      : webRequest.getAttribute(VERIFIED_MEMBER_ID, RequestAttributes.SCOPE_REQUEST);
    if (verified instanceof Long memberId) return memberId;
    return accountService.requireActiveMemberId(user.getSubject());
  }
}
