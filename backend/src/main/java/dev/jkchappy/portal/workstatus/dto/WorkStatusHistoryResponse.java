package dev.jkchappy.portal.workstatus.dto;

import dev.jkchappy.portal.workstatus.WorkStatusAction;
import java.time.Instant;
import java.time.LocalDate;

// 근무 상황 변경 이력 한 건 (등록은 after, 삭제는 before만 있음)
// 이력 저장을 시작하기 전의 변경처럼 내용을 알 수 없는 쪽은 null, 바꾼 사람을 알 수 없으면 actorName이 null
public record WorkStatusHistoryResponse(String id, WorkStatusAction action, String actorName, Instant changedAt,
  Snapshot before, Snapshot after) {

  public record Snapshot(String label, LocalDate startDate, LocalDate endDate) {}
}
