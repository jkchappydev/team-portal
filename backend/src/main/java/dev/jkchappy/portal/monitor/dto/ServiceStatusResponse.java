package dev.jkchappy.portal.monitor.dto;

import java.time.OffsetDateTime;
import java.util.List;

// 모니터링 상세 화면: 애플리케이션·DB 동작 상태 (마지막으로 확인한 결과, 아직 확인 전이면 checkedAt이 null)
public record ServiceStatusResponse(OffsetDateTime checkedAt, PortalDatabase portalDatabase, List<Check> apps,
  List<Check> databases) {

  // id는 확인 대상 번호 (수정·삭제·순서 변경용)
  // 주소 호출(HTTP) 또는 포트 연결(TCP) 결과, statusCode는 HTTP일 때만, server는 어느 운영 서버 것인지(없으면 포털 서버)
  public record Check(Long id, String server, String name, String target, String kind, boolean up, Integer statusCode,
    Long responseMs, String message) {

    // 확인 결과는 그대로 두고 대상 정보만 바꿈 (이름·순서만 고친 경우 다시 확인하지 않음)
    public Check describedAs(Long id, String server, String name) {
      return new Check(id, server, name, target, kind, up, statusCode, responseMs, message);
    }
  }

  // 포털이 쓰는 DB에 직접 쿼리한 결과 (실패하면 up=false와 message만)
  public record PortalDatabase(boolean up, String version, Long responseMs, Integer connections, Long sizeBytes,
    String message) {
  }
}
