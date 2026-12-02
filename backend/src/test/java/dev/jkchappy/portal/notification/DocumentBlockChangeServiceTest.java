package dev.jkchappy.portal.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.document.DocumentService;
import dev.jkchappy.portal.document.dto.BlockChangeRequest;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, DocumentBlockChangeService.class, DocumentBlockChangeServiceTest.FixedClock.class})
class DocumentBlockChangeServiceTest {

  static final Instant NOW = Instant.parse("2026-12-01T03:00:00Z");

  @TestConfiguration
  static class FixedClock {
    @Bean
    Clock clock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }
  }

  @Autowired
  private DocumentBlockChangeService service;

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private DocumentReadRepository documentReadRepository;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  @MockitoBean
  private DocumentService documentService;

  private Long me;
  private Long other;
  private Long docId;

  @BeforeEach
  void setUp() {
    me = memberRepository.save(Member.create("나")).getId();
    other = memberRepository.save(Member.create("동료")).getId();
    Long spaceId = spaceRepository.save(Space.create("개발", null, other)).getId();
    docId = documentRepository.saveAndFlush(Document.create(spaceId, "회의록", other)).getId();
  }

  private static BlockChangeRequest change(String id, Instant at, Long by) {
    return new BlockChangeRequest(id, at.toEpochMilli(), by);
  }

  private Instant changedAt(String blockId) {
    return jdbcTemplate.queryForObject(
      "select changed_at from document_block_change where document_id = ? and block_id = ?",
      java.sql.Timestamp.class, docId, blockId).toInstant();
  }

  private int rowCount() {
    return jdbcTemplate.queryForObject("select count(*) from document_block_change where document_id = ?",
      Integer.class, docId);
  }

  @Test
  void findUnread_onlyOthersChangesAfterMyLastRead_newestFirst() {
    Instant read = NOW.minusSeconds(600);
    documentReadRepository.upsert(me, docId, read);
    service.record(docId, List.of(
      change("before-read", read.minusSeconds(60), other),
      change("mine", read.plusSeconds(60), me),
      change("older", read.plusSeconds(60), other),
      change("newer", read.plusSeconds(120), other)), null);

    assertThat(service.findUnreadChangedBlockIds(me, docId)).containsExactly("newer", "older");
  }

  @Test
  void findUnread_neverReadDocument_returnsEmpty() {
    service.record(docId, List.of(change("b1", NOW.minusSeconds(10), other)), null);

    assertThat(service.findUnreadChangedBlockIds(me, docId)).isEmpty();
  }

  @Test
  void findRecent_onlyLastEditorsLastEdit_regardlessOfRead_newestFirst() {
    Instant last = NOW.minusSeconds(60);
    documentReadRepository.upsert(me, docId, NOW);
    service.record(docId, List.of(
      change("earlier-edit", last.minusSeconds(10 * 60), other),
      change("someone-else", last.minusSeconds(30), me),
      change("same-save", last.minusSeconds(20), other),
      change("latest", last, other)), null);

    assertThat(service.findRecentChangedBlockIds(docId)).containsExactly("latest", "same-save");
  }

  @Test
  void findRecent_noChanges_returnsEmpty() {
    assertThat(service.findRecentChangedBlockIds(docId)).isEmpty();
  }

  @Test
  void findUnread_deletedDocument_throwsNotFound() {
    when(documentService.getLiveDocument(docId)).thenThrow(new BusinessException(ErrorCode.NOT_FOUND));

    assertThatThrownBy(() -> service.findUnreadChangedBlockIds(me, docId)).isInstanceOf(BusinessException.class);
  }

  @Test
  void record_sameBlockAgain_keepsOneRowWithLatestChange_andIgnoresLateOlderSave() {
    service.record(docId, List.of(change("b1", NOW.minusSeconds(30), other)), null);
    service.record(docId, List.of(change("b1", NOW.minusSeconds(10), me)), null);
    // 늦게 도착한 이전 저장은 최신 기록을 덮지 않음
    service.record(docId, List.of(change("b1", NOW.minusSeconds(20), other)), null);

    assertThat(rowCount()).isEqualTo(1);
    assertThat(changedAt("b1")).isEqualTo(NOW.minusSeconds(10));
  }

  @Test
  void record_futureTime_clampedToNow_andInvalidIdsIgnored() {
    service.record(docId, List.of(
      change("future", NOW.plusSeconds(3600), other),
      change("", NOW, other),
      change("x".repeat(65), NOW, other)), null);

    assertThat(rowCount()).isEqualTo(1);
    assertThat(changedAt("future")).isEqualTo(NOW);
  }

  @Test
  void record_removedBlocks_deletesRows() {
    service.record(docId, List.of(change("b1", NOW, other), change("b2", NOW, other)), null);

    service.record(docId, List.of(), List.of("b1", "unknown"));

    assertThat(rowCount()).isEqualTo(1);
    assertThat(changedAt("b2")).isEqualTo(NOW);
  }

  @Test
  void record_nullLists_doesNothing() {
    service.record(docId, null, null);

    assertThat(rowCount()).isZero();
  }
}
