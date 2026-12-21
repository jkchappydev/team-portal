package dev.jkchappy.portal.feedback;

import dev.jkchappy.portal.attachment.FileStorage;
import dev.jkchappy.portal.attachment.UploadFiles;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

// 버그 및 건의 게시판: 누구나 등록(이미지 여러 장 첨부), 수정·삭제는 작성자만, 완료 표시는 관리자만
@Slf4j
@Service
@RequiredArgsConstructor
public class FeedbackService {

  // 한 쪽에 보여 줄 글 수
  static final int PAGE_SIZE = 20;
  // 글 하나에 첨부할 수 있는 이미지 수와 한 장 크기
  static final int MAX_IMAGES = 10;
  static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;
  private static final Set<String> IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");

  private static final String SELECT = "select f.id, f.title, f.content, f.created_by, c.name, f.created_at, f.updated_at, "
    + "f.done_at, m.name from feedback f join member c on c.id = f.created_by left join member m on m.id = f.done_by ";

  private final JdbcTemplate jdbcTemplate;
  private final FileStorage fileStorage;
  private final Clock clock;

  // 화면에 내려보낼 이미지 파일
  public record ImageFile(Resource resource, String contentType) {
  }

  // 최신순 한 쪽 (작성자·완료자 이름은 같은 조회로, 이미지는 그 쪽 글 전체를 한 번에 조회)
  @Transactional(readOnly = true)
  public FeedbackPage list(int page) {
    Long total = jdbcTemplate.queryForObject("select count(*) from feedback", Long.class);
    List<FeedbackItem> items = jdbcTemplate.query(SELECT + "order by f.created_at desc, f.id desc limit ? offset ?",
      (rs, i) -> item(rs), PAGE_SIZE, (long) Math.max(page, 0) * PAGE_SIZE);
    return new FeedbackPage(withImages(items), total == null ? 0 : total);
  }

  @Transactional(readOnly = true)
  public FeedbackItem get(Long id) {
    List<FeedbackItem> found = jdbcTemplate.query(SELECT + "where f.id = ?", (rs, i) -> item(rs), id);
    if (found.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "글을 찾을 수 없습니다.");
    return withImages(found).get(0);
  }

  @Transactional
  public FeedbackItem create(FeedbackRequest request, List<MultipartFile> images, Long userId) {
    List<MultipartFile> uploads = validImages(images, 0);
    Timestamp now = Timestamp.from(clock.instant());
    Long id = jdbcTemplate.queryForObject("insert into feedback (title, content, created_by, created_at, updated_at) "
      + "values (?, ?, ?, ?, ?) returning id", Long.class, request.title().trim(), request.content().trim(), userId, now, now);
    saveImages(id, uploads, 0, now);
    return get(id);
  }

  // 남길 기존 이미지(keepImageIds)를 빼고 지우고, 새 이미지를 뒤에 붙임
  @Transactional
  public FeedbackItem update(Long id, FeedbackRequest request, List<Long> keepImageIds, List<MultipartFile> images, Long userId) {
    FeedbackItem item = requireWriter(id, userId);
    Set<Long> keep = keepImageIds == null ? Set.of() : new HashSet<>(keepImageIds);
    List<Long> removed = item.images().stream().map(FeedbackImage::id).filter(imageId -> !keep.contains(imageId)).toList();
    int kept = item.images().size() - removed.size();
    List<MultipartFile> uploads = validImages(images, kept);
    deleteImages(removed);
    Timestamp now = Timestamp.from(clock.instant());
    jdbcTemplate.update("update feedback set title = ?, content = ?, updated_at = ? where id = ?",
      request.title().trim(), request.content().trim(), now, id);
    Integer last = jdbcTemplate.queryForObject("select coalesce(max(sort_order), -1) from feedback_image where feedback_id = ?",
      Integer.class, id);
    saveImages(id, uploads, (last == null ? -1 : last) + 1, now);
    return get(id);
  }

  @Transactional
  public void delete(Long id, Long userId) {
    FeedbackItem item = requireWriter(id, userId);
    deleteImages(item.images().stream().map(FeedbackImage::id).toList());
    jdbcTemplate.update("delete from feedback where id = ?", id);
  }

  // 관리자 완료 표시·취소 (완료한 관리자와 시각을 남김)
  @Transactional
  public FeedbackItem markDone(Long id, boolean done, Long adminId) {
    get(id);
    jdbcTemplate.update("update feedback set done_at = ?, done_by = ? where id = ?",
      done ? Timestamp.from(clock.instant()) : null, done ? adminId : null, id);
    return get(id);
  }

  @Transactional(readOnly = true)
  public ImageFile loadImage(Long imageId) {
    List<String[]> found = jdbcTemplate.query("select stored_name, content_type from feedback_image where id = ?",
      (rs, i) -> new String[] {rs.getString(1), rs.getString(2)}, imageId);
    if (found.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "이미지를 찾을 수 없습니다.");
    return new ImageFile(fileStorage.load(found.get(0)[0]), found.get(0)[1]);
  }

  // 수정·삭제는 작성자 본인만
  private FeedbackItem requireWriter(Long id, Long userId) {
    FeedbackItem item = get(id);
    if (!item.createdBy().equals(userId)) {
      throw new BusinessException(ErrorCode.FORBIDDEN, "본인이 작성한 글만 수정하거나 삭제할 수 있습니다.");
    }
    return item;
  }

  // 빈 칸은 무시하고 형식·크기·장 수 확인 (이미 있는 이미지 수 포함 MAX_IMAGES장까지)
  private static List<MultipartFile> validImages(List<MultipartFile> images, int existing) {
    List<MultipartFile> uploads = images == null ? List.of() : images.stream().filter(file -> file != null && !file.isEmpty()).toList();
    if (existing + uploads.size() > MAX_IMAGES) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이미지는 글 하나에 " + MAX_IMAGES + "장까지 첨부할 수 있습니다.");
    }
    for (MultipartFile file : uploads) {
      if (!IMAGE_TYPES.contains(imageType(file))) {
        throw new BusinessException(ErrorCode.INVALID_INPUT, "PNG, JPG, GIF, WEBP 이미지만 첨부할 수 있습니다.");
      }
      if (file.getSize() > MAX_IMAGE_BYTES) {
        throw new BusinessException(ErrorCode.FILE_TOO_LARGE, "이미지는 한 장에 10MB까지 첨부할 수 있습니다.");
      }
    }
    return uploads;
  }

  private static String imageType(MultipartFile file) {
    return file.getContentType() == null ? "" : file.getContentType().toLowerCase();
  }

  // 파일을 저장하고 기록 (롤백되면 저장한 파일 삭제)
  private void saveImages(Long feedbackId, List<MultipartFile> uploads, int firstOrder, Timestamp now) {
    if (uploads.isEmpty()) return;
    List<String> saved = new ArrayList<>();
    afterCompletion(List.of(), saved);
    int order = firstOrder;
    for (MultipartFile file : uploads) {
      String storedName;
      try (InputStream in = file.getInputStream()) {
        storedName = fileStorage.save(in);
      } catch (IOException e) {
        throw new UncheckedIOException(e);
      }
      saved.add(storedName);
      jdbcTemplate.update("insert into feedback_image (feedback_id, stored_name, original_name, content_type, size, sort_order, created_at) "
        + "values (?, ?, ?, ?, ?, ?, ?)", feedbackId, storedName, UploadFiles.sanitizeName(file.getOriginalFilename()),
        imageType(file), file.getSize(), order++, now);
    }
  }

  // 기록을 지우고 커밋되면 파일 삭제
  private void deleteImages(Collection<Long> imageIds) {
    if (imageIds.isEmpty()) return;
    List<String> storedNames = new ArrayList<>();
    for (Long imageId : imageIds) {
      storedNames.addAll(jdbcTemplate.queryForList("delete from feedback_image where id = ? returning stored_name", String.class, imageId));
    }
    afterCompletion(storedNames, List.of());
  }

  private void afterCompletion(List<String> committedGarbage, List<String> rollbackGarbage) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      committedGarbage.forEach(this::deleteQuietly);
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override
      public void afterCompletion(int status) {
        (status == STATUS_COMMITTED ? committedGarbage : rollbackGarbage).forEach(FeedbackService.this::deleteQuietly);
      }
    });
  }

  private void deleteQuietly(String storedName) {
    try {
      fileStorage.delete(storedName);
    } catch (RuntimeException e) {
      log.warn("버그 및 건의 이미지 파일 삭제 실패: {}", storedName, e);
    }
  }

  // 글 목록의 이미지를 한 번에 조회해 붙임
  private List<FeedbackItem> withImages(List<FeedbackItem> items) {
    if (items.isEmpty()) return items;
    Long[] ids = items.stream().map(FeedbackItem::id).toArray(Long[]::new);
    Map<Long, List<FeedbackImage>> images = jdbcTemplate.query(
        "select id, feedback_id, original_name from feedback_image where feedback_id = any(?) order by feedback_id, sort_order, id",
        (rs, i) -> new FeedbackImage(rs.getLong(1), rs.getLong(2), rs.getString(3)), (Object) ids)
      .stream().collect(Collectors.groupingBy(FeedbackImage::feedbackId));
    return items.stream().map(item -> item.withImages(images.getOrDefault(item.id(), List.of()))).toList();
  }

  private static FeedbackItem item(ResultSet rs) throws SQLException {
    return new FeedbackItem(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getLong(4), rs.getString(5),
      instant(rs.getTimestamp(6)), instant(rs.getTimestamp(7)), instant(rs.getTimestamp(8)), rs.getString(9), List.of());
  }

  private static Instant instant(Timestamp timestamp) {
    return timestamp == null ? null : timestamp.toInstant();
  }
}
