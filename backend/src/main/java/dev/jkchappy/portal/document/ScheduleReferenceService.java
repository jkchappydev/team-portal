package dev.jkchappy.portal.document;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 본문이 쓰는 일정(WBS) 기록과, 어느 본문에서도 쓰이지 않는 일정 찾기
@Service
@RequiredArgsConstructor
public class ScheduleReferenceService {

  private final NamedParameterJdbcTemplate jdbc;
  private final DocumentRepository documentRepository;

  // 본문 저장 직후 지금 본문의 일정 목록으로 맞춤
  // scheduleIds가 null이면(일정 정보를 보내지 않는 협업 서버) 확인 대기로 남겨 나중에 다시 확인
  @Transactional
  public void sync(Long documentId, Collection<Long> scheduleIds) {
    if (scheduleIds == null) {
      return;
    }
    jdbc.update("delete from schedule_scan_pending where document_id = :id", Map.of("id", documentId));
    replace(documentId, scheduleIds);
  }

  // 확인 대기 본문을 확인한 결과 기록 (그사이 본문이 저장돼 이미 확인됐으면 예전 내용이므로 버림)
  @Transactional
  public void completeScan(Long documentId, Collection<Long> scheduleIds) {
    if (jdbc.update("delete from schedule_scan_pending where document_id = :id", Map.of("id", documentId)) == 1) {
      replace(documentId, scheduleIds);
    }
  }

  @Transactional(readOnly = true)
  public List<Long> findPendingScans(long afterId, int limit) {
    return jdbc.queryForList("select document_id from schedule_scan_pending where document_id > :after "
      + "order by document_id limit :limit", Map.of("after", afterId, "limit", limit), Long.class);
  }

  // 휴지통에 있는 페이지의 본문도 복원하면 다시 쓰이므로 삭제 여부와 관계없이 돌려줌 (없으면 null)
  @Transactional(readOnly = true)
  public byte[] findContentState(Long documentId) {
    return jdbc.query("select content_state from document where id = :id", Map.of("id", documentId),
      rs -> rs.next() ? rs.getBytes(1) : null);
  }

  // 쓰이지 않는 일정 표시를 지금 기준으로 맞춤, 확인하지 않은 본문이 남아 있으면 아무것도 바꾸지 않고 false
  @Transactional
  public boolean refreshUnused(Instant now) {
    if (hasPendingScans()) {
      return false;
    }
    jdbc.update("delete from unused_schedule u where exists "
      + "(select 1 from document_schedule r where r.schedule_id = u.schedule_id)", Map.of());
    jdbc.update("insert into unused_schedule (schedule_id, unused_since) select d.id, :now from document d "
      + "where d.kind = 'WBS' and not exists (select 1 from document_schedule r where r.schedule_id = d.id) "
      + "on conflict do nothing", Map.of("now", Timestamp.from(now)));
    return true;
  }

  // cutoff 이전부터 계속 쓰이지 않은 일정, 오래된 것부터
  @Transactional(readOnly = true)
  public List<Long> findUnusedSince(Instant cutoff, int limit) {
    return jdbc.queryForList("select schedule_id from unused_schedule where unused_since <= :cutoff "
      + "order by unused_since, schedule_id limit :limit",
      Map.of("cutoff", Timestamp.from(cutoff), "limit", limit), Long.class);
  }

  // 지우기 직전 확인: 그사이 되돌리기 등으로 다시 쓰이거나 확인하지 않은 본문이 생겼는지
  @Transactional(readOnly = true)
  public boolean isUnused(Long scheduleId) {
    return !hasPendingScans() && Boolean.FALSE.equals(jdbc.queryForObject(
      "select exists (select 1 from document_schedule where schedule_id = :id)", Map.of("id", scheduleId), Boolean.class));
  }

  private boolean hasPendingScans() {
    return Boolean.TRUE.equals(jdbc.queryForObject("select exists (select 1 from schedule_scan_pending)", Map.of(), Boolean.class));
  }

  private void replace(Long documentId, Collection<Long> scheduleIds) {
    Set<Long> existing = new HashSet<>(jdbc.queryForList(
      "select schedule_id from document_schedule where document_id = :id", Map.of("id", documentId), Long.class));
    // 본문은 몇 초마다 저장되므로 일정이 그대로면 아무것도 하지 않음
    if (existing.equals(new HashSet<>(scheduleIds))) {
      return;
    }
    jdbc.update("delete from document_schedule where document_id = :id", Map.of("id", documentId));
    if (!scheduleIds.isEmpty()) {
      // 없는 문서나 일정이 아닌 문서 ID는 무시
      jdbc.update("insert into document_schedule (document_id, schedule_id) select p.id, s.id from document p, document s "
        + "where p.id = :id and s.id in (:scheduleIds) and s.kind = 'WBS'",
        Map.of("id", documentId, "scheduleIds", scheduleIds));
      // 소속 페이지가 이미 휴지통에 있는 일정을 붙여넣었으면 이 페이지 아래로 옮김
      documentRepository.rehomeHiddenSchedules();
    }
  }
}
