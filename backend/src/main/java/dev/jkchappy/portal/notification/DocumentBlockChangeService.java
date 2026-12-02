package dev.jkchappy.portal.notification;

import dev.jkchappy.portal.document.DocumentService;
import dev.jkchappy.portal.document.dto.BlockChangeRequest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 본문 블록별 마지막 수정 기록과, 팀원이 마지막으로 확인한 뒤 다른 사람이 바꾼 블록 조회
@Service
@RequiredArgsConstructor
public class DocumentBlockChangeService {

  // 블록 ID 최대 길이 (편집기 블록 ID는 UUID 36자)
  static final int MAX_BLOCK_ID_LENGTH = 64;
  // 한 번에 돌려주는 변경 블록 수 (화면은 앞쪽 블록부터 표시)
  static final int MAX_UNREAD_BLOCKS = 500;
  // 마지막 수정으로 보는 범위: 마지막 수정 시각에서 이만큼 앞까지 (한 번 저장에 함께 바뀐 블록 묶음)
  static final long RECENT_WINDOW_SECONDS = 2 * 60;

  private static final String UPSERT = "insert into document_block_change (document_id, block_id, changed_at, changed_by) "
    + "values (?, ?, ?, ?) on conflict (document_id, block_id) do update "
    + "set changed_at = excluded.changed_at, changed_by = excluded.changed_by "
    // 늦게 도착한 이전 저장이 최신 기록을 덮지 않게 함
    + "where document_block_change.changed_at <= excluded.changed_at";

  private final JdbcTemplate jdbcTemplate;
  private final DocumentService documentService;
  private final Clock clock;

  // 협업 서버가 보낸 블록 수정·삭제 반영 (잘못된 블록 ID는 무시, 미래 시각은 지금으로 맞춤)
  @Transactional
  public void record(Long documentId, List<BlockChangeRequest> changes, List<String> removedIds) {
    if (removedIds != null) {
      List<Object[]> deletes = removedIds.stream()
        .filter(DocumentBlockChangeService::isValidBlockId)
        .distinct()
        .map(id -> new Object[] {documentId, id})
        .toList();
      if (!deletes.isEmpty()) {
        jdbcTemplate.batchUpdate("delete from document_block_change where document_id = ? and block_id = ?", deletes);
      }
    }
    if (changes == null || changes.isEmpty()) {
      return;
    }
    Instant now = clock.instant();
    // 같은 블록이 여러 번 오면 가장 늦은 수정만 남김
    Map<String, BlockChangeRequest> latest = changes.stream()
      .filter(Objects::nonNull)
      .filter(change -> isValidBlockId(change.id()))
      .collect(Collectors.toMap(BlockChangeRequest::id, Function.identity(),
        (a, b) -> a.changedAt() >= b.changedAt() ? a : b));
    List<Object[]> upserts = latest.values().stream()
      .map(change -> {
        Instant at = Instant.ofEpochMilli(change.changedAt());
        return new Object[] {documentId, change.id(), Timestamp.from(at.isAfter(now) ? now : at), change.changedBy()};
      })
      .toList();
    if (!upserts.isEmpty()) {
      jdbcTemplate.batchUpdate(UPSERT, upserts);
    }
  }

  // memberId가 이 문서를 마지막으로 확인한 뒤 다른 사람이 바꾼 블록 ID (최근 수정순)
  // 한 번도 확인하지 않은 문서는 문서 전체가 새 내용이라 빈 목록
  @Transactional(readOnly = true)
  public List<String> findUnreadChangedBlockIds(Long memberId, Long documentId) {
    documentService.getLiveDocument(documentId);
    return jdbcTemplate.queryForList(
      "select c.block_id from document_block_change c "
        + "join document_read r on r.document_id = c.document_id and r.member_id = ? "
        + "where c.document_id = ? and c.changed_at > r.read_at "
        + "and (c.changed_by is null or c.changed_by <> ?) "
        + "order by c.changed_at desc limit ?",
      String.class, memberId, documentId, memberId, MAX_UNREAD_BLOCKS);
  }

  // 읽음 여부와 상관없이 마지막 수정만: 마지막으로 고친 사람이 그 직전(2분 안)에 바꾼 블록 ID (최근 수정순, 메인 최근 수정 목록에서 사용)
  @Transactional(readOnly = true)
  public List<String> findRecentChangedBlockIds(Long documentId) {
    documentService.getLiveDocument(documentId);
    return jdbcTemplate.queryForList(
      "with last as (select changed_at, changed_by from document_block_change where document_id = ? "
        + "order by changed_at desc limit 1) "
        + "select c.block_id from document_block_change c, last where c.document_id = ? "
        + "and c.changed_by is not distinct from last.changed_by "
        + "and c.changed_at >= last.changed_at - make_interval(secs => ?) "
        + "order by c.changed_at desc limit ?",
      String.class, documentId, documentId, RECENT_WINDOW_SECONDS, MAX_UNREAD_BLOCKS);
  }

  private static boolean isValidBlockId(String id) {
    return id != null && !id.isBlank() && id.length() <= MAX_BLOCK_ID_LENGTH;
  }
}
