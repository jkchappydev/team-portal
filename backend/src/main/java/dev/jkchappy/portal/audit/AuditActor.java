package dev.jkchappy.portal.audit;

// 지금 요청을 보낸 로그인 사용자의 구글 계정 식별자 (인증 필터가 확인을 마친 뒤 설정하고 요청이 끝나면 비움)
// SecurityContext를 직접 읽지 않는 이유: 세션을 DB에서 읽는 트랜잭션 안에서 다시 세션을 읽어 무한 반복됨
public final class AuditActor {

  private static final ThreadLocal<String> SUBJECT = new ThreadLocal<>();

  private AuditActor() {
  }

  public static void set(String subject) {
    SUBJECT.set(subject);
  }

  public static void clear() {
    SUBJECT.remove();
  }

  // 로그인 처리·주기 작업·협업 서버 요청은 null
  static String current() {
    return SUBJECT.get();
  }
}
