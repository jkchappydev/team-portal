package dev.jkchappy.portal.seatchart;

import dev.jkchappy.portal.attachment.FileStorage;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

// 부서원 목록의 자리 배치도 이미지 (부서에 하나만, 새로 올리면 이전 이미지는 지움)
@Slf4j
@Service
@RequiredArgsConstructor
public class SeatChartService {

  private static final Set<String> IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");
  // 도면 캡처는 해상도가 커서 프로필 이미지(2MB)보다 넉넉하게
  private static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;

  private final JdbcTemplate jdbcTemplate;
  private final FileStorage fileStorage;
  private final Clock clock;

  public record Image(Resource resource, String contentType) {
  }

  private record Row(String storedName, String contentType, Instant updatedAt, String updatedByName) {
  }

  @Transactional(readOnly = true)
  public SeatChartInfo find() {
    Row row = current();
    if (row == null) return SeatChartInfo.none();
    return new SeatChartInfo(true, row.updatedAt().toEpochMilli(), row.updatedAt(), row.updatedByName());
  }

  @Transactional(readOnly = true)
  public Image loadImage() {
    Row row = current();
    if (row == null) throw new BusinessException(ErrorCode.NOT_FOUND);
    return new Image(fileStorage.load(row.storedName()), row.contentType());
  }

  // 새 이미지를 저장하고, 커밋되면 이전 이미지 파일 삭제 (롤백되면 새 파일 삭제)
  @Transactional
  public SeatChartInfo replace(Long userId, MultipartFile file) {
    if (file == null || file.isEmpty()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "비어 있는 파일은 올릴 수 없습니다.");
    }
    String contentType = file.getContentType() == null ? "" : file.getContentType().toLowerCase();
    if (!IMAGE_TYPES.contains(contentType)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "PNG, JPG, GIF, WEBP 이미지만 올릴 수 있습니다.");
    }
    if (file.getSize() > MAX_IMAGE_BYTES) {
      throw new BusinessException(ErrorCode.FILE_TOO_LARGE, "자리 배치도는 10MB까지 올릴 수 있습니다.");
    }
    Row previous = lockCurrent();
    String storedName;
    try (InputStream in = file.getInputStream()) {
      storedName = fileStorage.save(in);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    jdbcTemplate.update("insert into seat_chart (id, stored_name, content_type, updated_by, updated_at) values (1, ?, ?, ?, ?) "
        + "on conflict (id) do update set stored_name = excluded.stored_name, content_type = excluded.content_type, "
        + "updated_by = excluded.updated_by, updated_at = excluded.updated_at",
      storedName, contentType, userId, Timestamp.from(clock.instant()));
    afterCompletion(previous == null ? null : previous.storedName(), storedName);
    return find();
  }

  @Transactional
  public void remove() {
    Row previous = lockCurrent();
    if (previous == null) return;
    jdbcTemplate.update("delete from seat_chart where id = 1");
    afterCompletion(previous.storedName(), null);
  }

  private Row current() {
    return first(jdbcTemplate.query("select s.stored_name, s.content_type, s.updated_at, m.name from seat_chart s "
      + "left join member m on m.id = s.updated_by where s.id = 1", (rs, i) -> new Row(rs.getString(1), rs.getString(2),
      rs.getTimestamp(3).toInstant(), rs.getString(4))));
  }

  // 동시에 두 사람이 바꿔도 이전 파일을 정확히 지우도록 행을 잠그고 읽음
  private Row lockCurrent() {
    return first(jdbcTemplate.query("select stored_name, content_type, updated_at from seat_chart where id = 1 for update",
      (rs, i) -> new Row(rs.getString(1), rs.getString(2), rs.getTimestamp(3).toInstant(), null)));
  }

  private static Row first(List<Row> rows) {
    return rows.isEmpty() ? null : rows.get(0);
  }

  // 커밋되면 버린 파일, 롤백되면 새로 저장한 파일을 지움 (파일 삭제 실패는 기록만)
  private void afterCompletion(String committedGarbage, String rollbackGarbage) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      deleteQuietly(committedGarbage);
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override
      public void afterCompletion(int status) {
        deleteQuietly(status == STATUS_COMMITTED ? committedGarbage : rollbackGarbage);
      }
    });
  }

  private void deleteQuietly(String storedName) {
    if (storedName == null) return;
    try {
      fileStorage.delete(storedName);
    } catch (RuntimeException e) {
      log.warn("자리 배치도 파일 삭제 실패: {}", storedName, e);
    }
  }
}
