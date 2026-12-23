package dev.jkchappy.portal.auth;

import dev.jkchappy.portal.auth.SessionGuard.SessionStatus;
import dev.jkchappy.portal.common.ApiResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

// 이미 만료된 세션의 요청은 보안 필터에서 먼저 끊김
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class SessionController {

  private final SessionGuard sessionGuard;

  // 자동 로그아웃까지 남은 시간
  @GetMapping("/session")
  public ApiResponse<SessionStatus> session(HttpSession session) {
    return ApiResponse.ok(sessionGuard.status(session));
  }

  // 로그인 유지 시간 연장
  @PostMapping("/session/extend")
  public ApiResponse<SessionStatus> extend(HttpSession session) {
    return ApiResponse.ok(sessionGuard.extend(session));
  }

  // 이전 화면을 새로고침하지 않은 탭이 보내는 조작 알림 (오류로 답하면 조작할 때마다 다시 보내므로 받기만 함)
  @PostMapping("/activity")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void activity() {
  }
}
