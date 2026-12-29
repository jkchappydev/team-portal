package dev.jkchappy.portal.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;

// 요청마다 세션의 마지막 사용 시각을 DB에 쓰지 않고, 저장된 시각이 일정 시간 지났을 때만 쓰는 저장소
// 로그인·연장·로그아웃처럼 세션 내용이 바뀌는 요청은 바로 저장
public class ThrottledSessionRepository implements SessionRepository<ThrottledSessionRepository.ThrottledSession> {

  private final SessionRepository<Session> delegate;
  private final Duration writeInterval;

  @SuppressWarnings("unchecked")
  public ThrottledSessionRepository(SessionRepository<? extends Session> delegate, Duration writeInterval) {
    this.delegate = (SessionRepository<Session>) delegate;
    this.writeInterval = writeInterval;
  }

  @Override
  public ThrottledSession createSession() {
    return new ThrottledSession(delegate.createSession(), writeInterval);
  }

  // 바뀐 내용이 없으면 원래 저장소가 DB에 쓰지 않음
  @Override
  public void save(ThrottledSession session) {
    delegate.save(session.delegate);
  }

  @Override
  public ThrottledSession findById(String id) {
    Session session = delegate.findById(id);
    return session == null ? null : new ThrottledSession(session, writeInterval);
  }

  @Override
  public void deleteById(String id) {
    delegate.deleteById(id);
  }

  public static final class ThrottledSession implements Session {

    private final Session delegate;
    private final Duration writeInterval;
    // 아직 DB에 쓰지 않은 마지막 사용 시각
    private Instant pendingAccess;

    private ThrottledSession(Session delegate, Duration writeInterval) {
      this.delegate = delegate;
      this.writeInterval = writeInterval;
    }

    @Override
    public void setLastAccessedTime(Instant lastAccessedTime) {
      if (lastAccessedTime.isBefore(delegate.getLastAccessedTime().plus(writeInterval))) {
        pendingAccess = lastAccessedTime;
        return;
      }
      pendingAccess = null;
      delegate.setLastAccessedTime(lastAccessedTime);
    }

    @Override
    public Instant getLastAccessedTime() {
      return pendingAccess == null ? delegate.getLastAccessedTime() : pendingAccess;
    }

    // 어차피 저장하는 요청이면 미뤄 둔 사용 시각도 함께 저장 (연장 직후의 세션이 표시된 시간보다 먼저 지워지지 않게)
    private void flushAccess() {
      if (pendingAccess == null) return;
      delegate.setLastAccessedTime(pendingAccess);
      pendingAccess = null;
    }

    @Override
    public String changeSessionId() {
      flushAccess();
      return delegate.changeSessionId();
    }

    @Override
    public void setAttribute(String attributeName, Object attributeValue) {
      flushAccess();
      delegate.setAttribute(attributeName, attributeValue);
    }

    @Override
    public void removeAttribute(String attributeName) {
      flushAccess();
      delegate.removeAttribute(attributeName);
    }

    @Override
    public void setMaxInactiveInterval(Duration interval) {
      flushAccess();
      delegate.setMaxInactiveInterval(interval);
    }

    @Override
    public String getId() {
      return delegate.getId();
    }

    @Override
    public <T> T getAttribute(String attributeName) {
      return delegate.getAttribute(attributeName);
    }

    @Override
    public Set<String> getAttributeNames() {
      return delegate.getAttributeNames();
    }

    @Override
    public Instant getCreationTime() {
      return delegate.getCreationTime();
    }

    @Override
    public Duration getMaxInactiveInterval() {
      return delegate.getMaxInactiveInterval();
    }

    @Override
    public boolean isExpired() {
      return delegate.isExpired();
    }
  }
}
