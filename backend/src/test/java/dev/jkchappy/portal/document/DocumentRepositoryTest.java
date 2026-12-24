package dev.jkchappy.portal.document;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceKind;
import dev.jkchappy.portal.space.SpaceSection;
import dev.jkchappy.portal.space.SpaceRepository;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class DocumentRepositoryTest {

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private PlatformTransactionManager transactionManager;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  // 팀 프로젝트 (검색·휴지통·알림은 그 팀 프로젝트의 문서만)
  private static Space teamSpace(String name, String team) {
    return Space.create(name, null, SpaceKind.PAGE, SpaceSection.INTERNAL, 1L, team);
  }

  private Document save(Long spaceId, String title, String plainText) {
    Document doc = documentRepository.saveAndFlush(Document.create(spaceId, title, 1L));
    jdbcTemplate.update("update document set plain_text = ? where id = ?", plainText, doc.getId());
    return doc;
  }

  private String plainText(Long documentId) {
    return jdbcTemplate.queryForObject("select plain_text from document where id = ?", String.class, documentId);
  }

  private byte[] contentState(Long documentId) {
    return documentRepository.findContent(documentId).orElseThrow().getContentState();
  }

  // 복제: 본문과 평문을 복사하고 원본·사본의 수정 시각은 그대로
  @Test
  void copyContent_copiesBodyOnly() {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));
    Document source = save(space.getId(), "원본", "");
    Document copy = save(space.getId(), "사본", "");
    documentRepository.updateContent(source.getId(), new byte[] {1, 2, 3}, "본문 내용", 1L, Instant.now());
    Instant before = jdbcTemplate.queryForObject("select updated_at from document where id = ?", java.sql.Timestamp.class, copy.getId()).toInstant();

    documentRepository.copyContent(source.getId(), copy.getId());

    assertThat(contentState(copy.getId())).containsExactly(1, 2, 3);
    assertThat(plainText(copy.getId())).isEqualTo("본문 내용");
    assertThat(jdbcTemplate.queryForObject("select updated_at from document where id = ?", java.sql.Timestamp.class, copy.getId()).toInstant())
      .isEqualTo(before);
  }

  // 본문을 한 번도 저장하지 않은 문서는 null
  @Test
  void findContent_neverSaved_returnsNullState() {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));

    assertThat(contentState(save(space.getId(), "새 문서", "").getId())).isNull();
  }

  // 바로 위뿐 아니라 더 위 페이지가 휴지통에 있어도 숨김, 자신만 휴지통에 있거나 상위가 모두 살아 있으면 제외
  @Test
  void findIdsUnderTrash_checksAllAncestors() {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));
    Document trashed = save(space.getId(), "휴지통", "");
    Document child = childOf(trashed, "하위");
    Document grandchild = childOf(child, "하위의 하위");
    Document live = save(space.getId(), "살아 있음", "");
    Document liveChild = childOf(live, "보이는 하위");
    trashed.softDelete();
    documentRepository.saveAndFlush(trashed);

    assertThat(documentRepository.findIdsUnderTrash(List.of(trashed.getId(), child.getId(), grandchild.getId(),
      live.getId(), liveChild.getId()))).containsExactlyInAnyOrder(child.getId(), grandchild.getId());
  }

  private Document childOf(Document parent, String title) {
    Document doc = Document.create(parent.getSpaceId(), title, 1L);
    doc.placeUnder(parent.getId());
    return documentRepository.saveAndFlush(doc);
  }

  @Test
  void search_matchesTitleAndPlainText_excludesDeleted() {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));
    save(space.getId(), "배포 절차", "");
    save(space.getId(), "회의록", "오늘 배포 일정 논의");
    Document deleted = save(space.getId(), "배포 삭제본", "");
    deleted.softDelete();
    documentRepository.saveAndFlush(deleted);
    save(space.getId(), "무관한 문서", "내용 없음");
    // 다른 팀 프로젝트 문서는 같은 말이 있어도 빠짐
    Space other = spaceRepository.save(teamSpace("운영", "운영팀"));
    save(other.getId(), "운영팀 배포", "");

    List<Document> result = documentRepository.search("%배포%", "개발팀");

    assertThat(result).extracting(Document::getTitle)
      .containsExactlyInAnyOrder("배포 절차", "회의록");
  }

  @Test
  void search_excludesDocumentsInDeletedSpace() {
    Space space = spaceRepository.save(teamSpace("보관", "개발팀"));
    save(space.getId(), "배포 문서", "");
    space.softDelete();
    spaceRepository.saveAndFlush(space);

    assertThat(documentRepository.search("%배포%", "개발팀")).isEmpty();
  }

  @Test
  void search_literalPercent_matchesOnlyLiteral() {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));
    save(space.getId(), "할인 100% 적용", "");
    save(space.getId(), "할인 1000 적용", "");

    List<Document> result = documentRepository.search("%100\\%%", "개발팀");

    assertThat(result).extracting(Document::getTitle).containsExactly("할인 100% 적용");
  }

  // 메인 화면 최근 수정된 게시글: 그 팀 프로젝트만, 수정 시각 최신순(먼저 만들었어도 나중에 고친 글이 위), WBS·삭제된 문서·삭제된 공간의 문서 제외, 개수 제한
  @Test
  void findRecentlyUpdated_newestFirst_excludesWbsAndDeleted() {
    Space space = spaceRepository.save(Space.create("개발", null, SpaceKind.PAGE, SpaceSection.INTERNAL, 1L, "개발팀"));
    Space removedSpace = spaceRepository.save(Space.create("보관", null, SpaceKind.PAGE, SpaceSection.INTERNAL, 1L, "개발팀"));
    Space otherTeam = spaceRepository.save(Space.create("운영", null, SpaceKind.PAGE, SpaceSection.INTERNAL, 1L, "운영팀"));
    Instant base = Instant.parse("2999-01-01T00:00:00Z");
    // 다른 팀 프로젝트 글은 가장 나중에 고쳐도 빠짐
    updatedAt(Document.create(otherTeam.getId(), "운영팀 글", 1L), base.plusSeconds(300));
    // 먼저 만들었지만 가장 나중에 고친 글
    Document edited = updatedAt(Document.create(space.getId(), "고친 예전 글", 1L), base.plusSeconds(90));
    Document newer = updatedAt(Document.create(space.getId(), "새 글", 1L), base.plusSeconds(60));
    updatedAt(Document.create(space.getId(), "오래된 글", 1L), base);
    updatedAt(Document.createWbs(space.getId(), "일정", 1L), base.plusSeconds(120));
    Document deleted = Document.create(space.getId(), "지운 글", 1L);
    deleted.softDelete();
    updatedAt(deleted, base.plusSeconds(180));
    updatedAt(Document.create(removedSpace.getId(), "보관 공간 글", 1L), base.plusSeconds(240));
    removedSpace.softDelete();
    spaceRepository.saveAndFlush(removedSpace);

    assertThat(documentRepository.findRecentlyUpdated("개발팀", 2)).extracting(Document::getId)
      .containsExactly(edited.getId(), newer.getId());

    // 같은 팀의 여러 프로젝트를 합쳐 최신순
    Space second = spaceRepository.save(Space.create("기획", null, SpaceKind.PAGE, SpaceSection.INTERNAL, 1L, "개발팀"));
    Document between = updatedAt(Document.create(second.getId(), "다른 프로젝트 글", 1L), base.plusSeconds(75));
    assertThat(documentRepository.findRecentlyUpdated("개발팀", 3)).extracting(Document::getId)
      .containsExactly(edited.getId(), between.getId(), newer.getId());
  }

  @Autowired
  private jakarta.persistence.EntityManager entityManager;

  // V35의 채우기 SQL을 지금 데이터에 다시 실행 (테이블은 마이그레이션으로 이미 있음)
  private void runBackfillSeed() throws Exception {
    String sql = new String(getClass().getResourceAsStream("/db/migration/V35__create_page_block_backfill.sql")
      .readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
    for (String statement : sql.split(";")) {
      String body = statement.lines().filter(l -> !l.trim().startsWith("--")).reduce("", (a, b) -> a + "\n" + b).trim();
      if (body.toUpperCase().startsWith("INSERT")) {
        entityManager.createNativeQuery(body).executeUpdate();
      }
    }
  }

  // 페이지 블록 자동 삽입 대상: 살아 있는 PAGE·FILE 하위가 있는 페이지, 최상위 항목이 있는 프로젝트의 본문
  // 삭제된 하위·WBS만 있는 상위와 삭제된 프로젝트는 제외, 가져가기는 한 번만 1을 돌려줌
  @Test
  void pageBlockBackfill_seedsParentsWithLiveChildren_andClaimsOnce() throws Exception {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));
    Document home = documentRepository.saveAndFlush(Document.create(space.getId(), "개발", 1L));
    space.assignHomeDocument(home.getId());
    spaceRepository.saveAndFlush(space);
    Document top = documentRepository.saveAndFlush(Document.create(space.getId(), "배포 절차", 1L));
    Document child = Document.create(space.getId(), "하위", 1L);
    child.placeUnder(top.getId());
    documentRepository.saveAndFlush(child);
    Document onlyWbs = documentRepository.saveAndFlush(Document.create(space.getId(), "일정 모음", 1L));
    Document wbs = Document.createWbs(space.getId(), "일정", 1L);
    wbs.placeUnder(onlyWbs.getId());
    documentRepository.saveAndFlush(wbs);
    Document onlyDeleted = documentRepository.saveAndFlush(Document.create(space.getId(), "지운 하위만", 1L));
    Document gone = Document.create(space.getId(), "지운 하위", 1L);
    gone.placeUnder(onlyDeleted.getId());
    gone.softDelete();
    documentRepository.saveAndFlush(gone);
    Space empty = spaceRepository.save(teamSpace("빈 프로젝트", "개발팀"));
    Document emptyHome = documentRepository.saveAndFlush(Document.create(empty.getId(), "빈 프로젝트", 1L));
    empty.assignHomeDocument(emptyHome.getId());
    spaceRepository.saveAndFlush(empty);

    runBackfillSeed();

    assertThat(documentRepository.claimPageBlockBackfill(home.getId())).isEqualTo(1);
    assertThat(documentRepository.claimPageBlockBackfill(home.getId())).isZero();
    assertThat(documentRepository.claimPageBlockBackfill(top.getId())).isEqualTo(1);
    assertThat(documentRepository.claimPageBlockBackfill(onlyWbs.getId())).isZero();
    assertThat(documentRepository.claimPageBlockBackfill(onlyDeleted.getId())).isZero();
    assertThat(documentRepository.claimPageBlockBackfill(emptyHome.getId())).isZero();
  }

  // 저장하면 Auditing이 지금 시각을 넣으므로 저장한 뒤 SQL로 시각을 맞춤
  private Document updatedAt(Document doc, Instant at) {
    Document saved = documentRepository.saveAndFlush(doc);
    entityManager.createNativeQuery("update document set updated_at = :at where id = :id")
      .setParameter("at", at).setParameter("id", saved.getId()).executeUpdate();
    entityManager.refresh(saved);
    return saved;
  }

  private void createdAt(Document doc, Instant at) {
    entityManager.createNativeQuery("update document set created_at = :at where id = :id")
      .setParameter("at", at).setParameter("id", doc.getId()).executeUpdate();
    entityManager.refresh(doc);
  }

  @Test
  void findTrashed_returnsDeletedDocsOnlyInLiveSpaces() {
    Space live = spaceRepository.save(teamSpace("살아있음", "개발팀"));
    Space dead = spaceRepository.save(teamSpace("삭제됨", "개발팀"));
    Document trashed = save(live.getId(), "휴지통 문서", "");
    trashed.softDelete();
    Document inDead = save(dead.getId(), "삭제 공간 문서", "");
    inDead.softDelete();
    save(live.getId(), "정상 문서", "");
    dead.softDelete();
    documentRepository.saveAllAndFlush(List.of(trashed, inDead));
    spaceRepository.saveAndFlush(dead);
    // 다른 팀 프로젝트의 휴지통 문서는 빠짐
    Space other = spaceRepository.save(teamSpace("운영", "운영팀"));
    Document otherTrashed = save(other.getId(), "운영팀 휴지통 문서", "");
    otherTrashed.softDelete();
    documentRepository.saveAndFlush(otherTrashed);

    assertThat(documentRepository.findTrashed("개발팀")).extracting(Document::getTitle)
      .containsExactly("휴지통 문서");
  }

  @Test
  void countLiveBySpaceIds_countsOnlyLiveDocuments() {
    Space a = spaceRepository.save(teamSpace("A", "개발팀"));
    Space b = spaceRepository.save(teamSpace("B", "개발팀"));
    save(a.getId(), "1", "");
    save(a.getId(), "2", "");
    Document gone = save(a.getId(), "3", "");
    gone.softDelete();
    documentRepository.saveAndFlush(gone);
    save(b.getId(), "4", "");

    var rows = documentRepository.countLiveBySpaceIds(List.of(a.getId(), b.getId()));

    assertThat(rows).extracting(r -> (Long) r[0], r -> (Long) r[1])
      .containsExactlyInAnyOrder(
        org.assertj.core.groups.Tuple.tuple(a.getId(), 2L),
        org.assertj.core.groups.Tuple.tuple(b.getId(), 1L));
  }

  // 프로젝트 본문 페이지는 하위 페이지 수에서 제외
  @Test
  void countLiveBySpaceIds_excludesHomeDocument() {
    Space space = spaceRepository.save(teamSpace("A", "개발팀"));
    Document home = save(space.getId(), "A", "");
    save(space.getId(), "하위", "");
    space.assignHomeDocument(home.getId());
    spaceRepository.saveAndFlush(space);

    var rows = documentRepository.countLiveBySpaceIds(List.of(space.getId()));

    assertThat(rows).extracting(r -> (Long) r[1]).containsExactly(1L);
  }

  @Test
  // 나중에 만든 페이지를 더 최근에 고쳐도 먼저 만든 페이지가 위
  void listBySpace_orderedByCreatedAt() {
    Space space = spaceRepository.save(teamSpace("개발", "개발팀"));
    Document first = save(space.getId(), "테스트1", "");
    Document second = save(space.getId(), "테스트2", "");
    updatedAt(first, Instant.parse("2026-11-01T00:00:00Z"));
    updatedAt(second, Instant.parse("2026-11-05T00:00:00Z"));
    createdAt(first, Instant.parse("2026-11-01T00:00:00Z"));
    createdAt(second, Instant.parse("2026-11-02T00:00:00Z"));

    List<Document> result =
      documentRepository.findBySpaceIdAndDeletedAtIsNullOrderBySortOrderAscCreatedAtAscIdAsc(space.getId());

    assertThat(result).extracting(Document::getTitle).containsExactly("테스트1", "테스트2");
  }

  // 각자 커밋되는 트랜잭션으로 문서를 만들고, 테스트 후 직접 정리
  private Long commitDocument(Long[] spaceHolder) {
    TransactionTemplate tx = new TransactionTemplate(transactionManager);
    return tx.execute(status -> {
      Space space = spaceRepository.save(teamSpace("동시성", "개발팀"));
      spaceHolder[0] = space.getId();
      Document doc = documentRepository.save(Document.create(space.getId(), "원래 제목", 1L));
      documentRepository.updateContent(doc.getId(), new byte[] {1}, "원래 본문", 1L, Instant.now());
      return doc.getId();
    });
  }

  private void cleanUp(Long documentId, Long spaceId) {
    new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
      documentRepository.deleteById(documentId);
      spaceRepository.deleteById(spaceId);
    });
  }

  // 별도 트랜잭션에서 협업 저장을 커밋
  private void commitContent(Long documentId, byte[] state, String plainText) {
    TransactionTemplate inner = new TransactionTemplate(transactionManager);
    inner.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    inner.executeWithoutResult(status ->
      documentRepository.updateContent(documentId, state, plainText, 2L, Instant.now()));
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void rename_committedAfterConcurrentSaveContent_keepsNewContent() {
    Long[] spaceId = new Long[1];
    Long documentId = commitDocument(spaceId);
    try {
      // 제목 수정용으로 문서를 읽은 뒤 협업 저장이 먼저 커밋되고 제목 수정이 나중에 커밋됨
      new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
        Document doc = documentRepository.findById(documentId).orElseThrow();
        commitContent(documentId, new byte[] {9, 9}, "새 본문");
        doc.rename("새 제목", 3L);
      });

      Document result = documentRepository.findById(documentId).orElseThrow();
      assertThat(result.getTitle()).isEqualTo("새 제목");
      assertThat(plainText(documentId)).isEqualTo("새 본문");
      assertThat(contentState(documentId)).containsExactly(9, 9);
    } finally {
      cleanUp(documentId, spaceId[0]);
    }
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void softDelete_committedAfterConcurrentSaveContent_keepsNewContent() {
    Long[] spaceId = new Long[1];
    Long documentId = commitDocument(spaceId);
    try {
      new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
        Document doc = documentRepository.findById(documentId).orElseThrow();
        commitContent(documentId, new byte[] {7}, "삭제 직전 본문");
        doc.softDelete();
      });

      Document result = documentRepository.findById(documentId).orElseThrow();
      assertThat(result.isDeleted()).isTrue();
      assertThat(plainText(documentId)).isEqualTo("삭제 직전 본문");
      assertThat(contentState(documentId)).containsExactly(7);
    } finally {
      cleanUp(documentId, spaceId[0]);
    }
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void saveContent_committedAfterConcurrentRename_keepsNewTitle() {
    Long[] spaceId = new Long[1];
    Long documentId = commitDocument(spaceId);
    try {
      new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
        Document doc = documentRepository.findById(documentId).orElseThrow();
        TransactionTemplate inner = new TransactionTemplate(transactionManager);
        inner.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        inner.executeWithoutResult(s ->
          documentRepository.findById(documentId).orElseThrow().rename("동시에 바뀐 제목", 3L));
        documentRepository.updateContent(doc.getId(), new byte[] {5}, "협업 본문", 2L, Instant.now());
      });

      Document result = documentRepository.findById(documentId).orElseThrow();
      assertThat(result.getTitle()).isEqualTo("동시에 바뀐 제목");
      assertThat(plainText(documentId)).isEqualTo("협업 본문");
    } finally {
      cleanUp(documentId, spaceId[0]);
    }
  }
}
