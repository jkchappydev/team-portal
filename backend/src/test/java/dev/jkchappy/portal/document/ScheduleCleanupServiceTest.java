package dev.jkchappy.portal.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.attachment.FileStorage;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

// 실제 DB에서 어느 본문에서도 쓰이지 않는 일정만 기간이 지난 뒤 지워지는지 검증
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, ScheduleCleanupService.class, ScheduleReferenceService.class, TrashService.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ScheduleCleanupServiceTest {

  private static final Instant START = Instant.parse("2027-01-10T19:10:00Z");

  @Autowired
  private ScheduleCleanupService cleanupService;

  @Autowired
  private ScheduleReferenceService references;

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  @Autowired
  private TrashService trashService;

  @Autowired
  private PlatformTransactionManager transactionManager;

  @MockitoBean
  private FileStorage fileStorage;

  @MockitoBean
  private Clock clock;

  private Long spaceId;

  @BeforeEach
  void setUp() {
    // 다른 테스트가 남긴 확인 대기 본문은 제외
    jdbcTemplate.update("delete from schedule_scan_pending");
    spaceId = spaceRepository.save(Space.create("개발", null, 1L)).getId();
  }

  private Long page() {
    return documentRepository.save(Document.create(spaceId, "페이지", 1L)).getId();
  }

  private Long schedule(Long pageId) {
    Document wbs = Document.createWbs(spaceId, "일정", 1L);
    wbs.placeUnder(pageId);
    Long id = documentRepository.save(wbs).getId();
    jdbcTemplate.update("insert into wbs_task (document_id, sort_order, name, created_by, updated_by, created_at, updated_at) "
      + "values (?, 0, '작업', 1, 1, now(), now())", id);
    return id;
  }

  private void saveBody(Long pageId, String body) {
    jdbcTemplate.update("update document set content_state = ? where id = ?", body.getBytes(), pageId);
  }

  private void runAfter(Duration elapsed) {
    when(clock.instant()).thenReturn(START.plus(elapsed));
    cleanupService.purgeUnused();
  }

  @Test
  void removedBlock_isPurgedAfterRetention() {
    Long page = page();
    Long removed = schedule(page);
    Long used = schedule(page);
    references.sync(page, List.of(removed, used));
    runAfter(Duration.ZERO);

    references.sync(page, List.of(used));
    runAfter(Duration.ofDays(1));
    runAfter(Duration.ofDays(30));
    assertThat(documentRepository.existsById(removed)).isTrue();

    runAfter(Duration.ofDays(31));
    assertThat(documentRepository.existsById(removed)).isFalse();
    assertThat(jdbcTemplate.queryForObject("select count(*) from wbs_task where document_id = ?", Integer.class, removed)).isZero();
    assertThat(documentRepository.existsById(used)).isTrue();
    assertThat(documentRepository.existsById(page)).isTrue();
  }

  // 되돌리기로 블록이 돌아오면 기간을 처음부터 다시 셈
  @Test
  void restoredBlock_resetsPeriod() {
    Long page = page();
    Long schedule = schedule(page);
    references.sync(page, List.of());
    runAfter(Duration.ZERO);
    references.sync(page, List.of(schedule));
    runAfter(Duration.ofDays(31));
    assertThat(documentRepository.existsById(schedule)).isTrue();

    references.sync(page, List.of());
    runAfter(Duration.ofDays(32));
    runAfter(Duration.ofDays(61));
    assertThat(documentRepository.existsById(schedule)).isTrue();
  }

  // 복사해 붙여넣은 다른 본문(휴지통에 있는 페이지 포함)이 쓰는 동안은 지우지 않음
  @Test
  void scheduleUsedByOtherPage_isKept() {
    Long page = page();
    Long schedule = schedule(page);
    Document other = documentRepository.findById(page()).orElseThrow();
    references.sync(page, List.of(schedule));
    references.sync(other.getId(), List.of(schedule));
    other.softDelete();
    documentRepository.save(other);

    references.sync(page, List.of());
    runAfter(Duration.ZERO);
    runAfter(Duration.ofDays(40));

    assertThat(documentRepository.existsById(schedule)).isTrue();
  }

  // 일정을 옮기거나 복사한 뒤 원래 페이지를 삭제하면 쓰는 페이지 아래로 옮겨 계속 보임
  @Test
  void rehomeHidden_movesToLivePageInOtherSpace() {
    Document origin = documentRepository.findById(page()).orElseThrow();
    Long nested = schedule(origin.getId());
    Long unshared = schedule(origin.getId());
    Space otherSpace = spaceRepository.save(Space.create("운영", null, 1L));
    Document other = documentRepository.save(Document.create(otherSpace.getId(), "다른 페이지", 1L));
    references.sync(origin.getId(), List.of(nested, unshared));
    references.sync(other.getId(), List.of(nested));
    // 원래 페이지가 살아 있는 동안은 그대로
    assertThat(documentRepository.findById(nested).orElseThrow().getParentId()).isEqualTo(origin.getId());

    origin.softDelete();
    documentRepository.save(origin);
    rehome();

    Document moved = documentRepository.findById(nested).orElseThrow();
    assertThat(moved.getParentId()).isEqualTo(other.getId());
    assertThat(moved.getSpaceId()).isEqualTo(otherSpace.getId());
    assertThat(documentRepository.findById(unshared).orElseThrow().getParentId()).isEqualTo(origin.getId());
  }

  // 프로젝트 본문이 쓰면 프로젝트 최상위로 옮기고, 삭제된 프로젝트의 일정도 옮김
  @Test
  void rehomeHidden_fromDeletedSpaceToHomeDocument() {
    Long schedule = schedule(page());
    Space target = spaceRepository.save(Space.create("운영", null, 1L));
    Document home = documentRepository.save(Document.create(target.getId(), "운영", 1L));
    target.assignHomeDocument(home.getId());
    spaceRepository.save(target);
    references.sync(home.getId(), List.of(schedule));
    Space deleted = spaceRepository.findById(spaceId).orElseThrow();
    deleted.softDelete();
    spaceRepository.save(deleted);
    rehome();

    Document moved = documentRepository.findById(schedule).orElseThrow();
    assertThat(moved.getSpaceId()).isEqualTo(target.getId());
    assertThat(moved.getParentId()).isNull();
  }

  // 원래 페이지를 영구 삭제해도 휴지통에 있는 다른 페이지가 쓰는 일정은 그 페이지와 함께 남음
  @Test
  void purgeDocument_keepsScheduleUsedByTrashedPage() {
    Document origin = documentRepository.findById(page()).orElseThrow();
    Document other = documentRepository.findById(page()).orElseThrow();
    Long shared = schedule(origin.getId());
    Long own = schedule(origin.getId());
    references.sync(origin.getId(), List.of(shared, own));
    references.sync(other.getId(), List.of(shared));
    origin.softDelete();
    other.softDelete();
    documentRepository.saveAll(List.of(origin, other));

    trashService.purgeDocument(origin.getId());

    assertThat(documentRepository.existsById(origin.getId())).isFalse();
    assertThat(documentRepository.existsById(own)).isFalse();
    assertThat(documentRepository.findById(shared).orElseThrow().getParentId()).isEqualTo(other.getId());
  }

  private void rehome() {
    new TransactionTemplate(transactionManager).executeWithoutResult(status -> documentRepository.rehomeHiddenSchedules());
  }

  // 확인하지 않은 본문이 하나라도 있으면 그 본문이 쓰는 일정일 수 있어 정리를 미룸
  @Test
  void pendingScan_postponesCleanup() {
    Long page = page();
    Long schedule = schedule(page);
    runAfter(Duration.ZERO);
    saveBody(page, "본문");
    assertThat(references.findPendingScans(0, 10)).containsExactly(page);
    assertThat(references.findContentState(page)).isEqualTo("본문".getBytes());

    runAfter(Duration.ofDays(40));
    assertThat(documentRepository.existsById(schedule)).isTrue();

    references.completeScan(page, List.of(schedule));
    assertThat(references.findPendingScans(0, 10)).isEmpty();
    runAfter(Duration.ofDays(41));
    assertThat(documentRepository.existsById(schedule)).isTrue();
  }

  // 확인하는 사이 본문이 저장됐으면 예전 본문의 결과로 덮어쓰지 않음
  @Test
  void completeScan_afterSave_isIgnored() {
    Long page = page();
    Long schedule = schedule(page);
    saveBody(page, "본문");
    references.sync(page, List.of(schedule));

    references.completeScan(page, List.of());

    assertThat(references.isUnused(schedule)).isFalse();
  }

  // 일정 정보를 보내지 않는 협업 서버의 저장은 확인 대기로 남고, 일정이 아닌 문서 ID는 기록하지 않음
  @Test
  void sync_nullAndUnknownIds() {
    Long page = page();
    saveBody(page, "본문");
    references.sync(page, null);
    assertThat(references.findPendingScans(0, 10)).containsExactly(page);

    references.sync(page, List.of(page, 999_999_999L));
    assertThat(jdbcTemplate.queryForObject("select count(*) from document_schedule where document_id = ?", Integer.class, page)).isZero();
  }
}
