package dev.jkchappy.portal.auth;

import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class SessionActivityController {

  private final Clock clock;

  // 사용자가 화면을 조작하고 있음을 알림 (이미 만료된 세션은 보안 필터에서 먼저 끊김)
  @PostMapping("/activity")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void activity(HttpSession session) {
    SessionGuard.markActivity(session, clock.instant());
  }
}
