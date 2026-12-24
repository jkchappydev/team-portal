package dev.jkchappy.portal.auth;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.audit.AccessEvent;
import dev.jkchappy.portal.audit.AccessLogService;
import dev.jkchappy.portal.audit.AuditActor;
import dev.jkchappy.portal.member.CurrentUserArgumentResolver;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;

@Configuration
@EnableConfigurationProperties(AuthProperties.class)
public class SecurityConfig {
  private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

  @Bean
  static SessionGuard sessionGuard(@Value("${app.auth.session-duration}") Duration duration,
    @Value("${app.auth.session-max-age}") Duration maxAge, Clock clock, AccountService accounts, AccessLogService accessLogs) {
    return new SessionGuard(duration, maxAge, clock, accounts, accessLogs);
  }

  @Bean
  SecurityFilterChain securityFilterChain(HttpSecurity http, PortalOidcUserService users,
    AccountService accounts, AccessLogService accessLogs, SessionGuard sessionGuard,
    HandlerExceptionResolver handlerExceptionResolver) throws Exception {
    SimpleUrlAuthenticationSuccessHandler toHome = new SimpleUrlAuthenticationSuccessHandler("/");
    toHome.setAlwaysUseDefaultTargetUrl(true);
    // 실시간 알림(SSE) 응답을 이어 쓰는 비동기 디스패치는 처음 요청에서 이미 인증을 거침
    http.authorizeHttpRequests(auth -> auth.dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
        .requestMatchers("/internal/**", "/oauth2/**", "/login/oauth2/**").permitAll()
        .requestMatchers("/api/**").authenticated().anyRequest().permitAll())
      .csrf(csrf -> csrf.spa().ignoringRequestMatchers("/internal/**"))
      .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, exception) ->
        handlerExceptionResolver.resolveException(request, response, null, new BusinessException(ErrorCode.UNAUTHENTICATED))))
      .oauth2Login(oauth -> oauth
        .userInfoEndpoint(info -> info.oidcUserService(users))
        // 로그인 시각·브라우저를 세션에 남기고 메인으로
        .successHandler((request, response, authentication) -> {
          sessionGuard.markLogin(request);
          toHome.onAuthenticationSuccess(request, response, authentication);
        })
        .failureHandler((request, response, exception) -> {
          String errorCode = exception instanceof OAuth2AuthenticationException oauthError
            ? oauthError.getError().getErrorCode() : exception.getClass().getSimpleName();
          log.warn("구글 로그인 실패: {}", errorCode);
          // 회사 계정이 아닌 경우는 로그인 처리 중에 이메일과 함께 이미 기록함
          if (!"domain_not_allowed".equals(errorCode)) accessLogs.record(AccessEvent.LOGIN_FAILURE, null, null, null, errorCode);
          response.sendRedirect("/login?error=" + ("domain_not_allowed".equals(errorCode) ? "domain" : "failed"));
        }))
      .logout(logout -> logout.logoutUrl("/api/auth/logout").logoutSuccessHandler((request, response, authentication) -> {
        if (authentication != null && authentication.getPrincipal() instanceof OidcUser user) {
          accessLogs.record(AccessEvent.LOGOUT, accounts.findMemberId(user.getSubject()), user.getEmail(), null, null);
        }
        response.setStatus(204);
      }))
      .addFilterAfter(new OncePerRequestFilter() {
        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
          throws ServletException, IOException {
          var authentication = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
          // 유지 시간이 지났거나 다른 브라우저에서 쓴 세션은 끊고 다시 로그인하게 함
          if (request.getRequestURI().startsWith("/api/") && !request.getRequestURI().equals("/api/auth/logout")
            && authentication != null && authentication.getPrincipal() instanceof OidcUser sessionUser
            && !sessionGuard.check(request, sessionUser)) {
            org.springframework.security.core.context.SecurityContextHolder.clearContext();
            handlerExceptionResolver.resolveException(request, response, null, new BusinessException(ErrorCode.UNAUTHENTICATED));
            return;
          }
          if (request.getRequestURI().startsWith("/api/") && !request.getRequestURI().equals("/api/auth/me")
            && !request.getRequestURI().equals("/api/auth/logout") && authentication != null
            && authentication.getPrincipal() instanceof OidcUser user) {
            try {
              // 컨트롤러가 같은 요청에서 다시 조회하지 않도록 확인한 팀원 번호를 넘김
              request.setAttribute(CurrentUserArgumentResolver.VERIFIED_MEMBER_ID, accounts.requireActiveMemberId(user.getSubject()));
            }
            catch (BusinessException e) { handlerExceptionResolver.resolveException(request, response, null, e); return; }
          }
          // 이 요청에서 바꾼 데이터의 작업자로 남김
          if (authentication != null && authentication.getPrincipal() instanceof OidcUser user) AuditActor.set(user.getSubject());
          try { chain.doFilter(request, response); }
          finally { AuditActor.clear(); }
        }
      }, AnonymousAuthenticationFilter.class);
    return http.build();
  }
}
