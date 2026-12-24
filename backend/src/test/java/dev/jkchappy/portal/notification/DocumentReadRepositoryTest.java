package dev.jkchappy.portal.notification;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class DocumentReadRepositoryTest {

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private DocumentReadRepository documentReadRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private NotificationSettingRepository notificationSettingRepository;

  @Autowired
  private DocumentMentionRepository documentMentionRepository;

  @Autowired
  private jakarta.persistence.EntityManager entityManager;

  private Long me;
  private Long other;
  private Long spaceId;
  private final Instant since = Instant.now().minus(14, ChronoUnit.DAYS);

  @BeforeEach
  void setUp() {
    me = memberRepository.save(Member.create("나")).getId();
    other = memberRepository.save(Member.create("동료")).getId();
    spaceId = spaceRepository.save(Space.create("개발", null, dev.jkchappy.portal.space.SpaceKind.PAGE,
      dev.jkchappy.portal.space.SpaceSection.INTERNAL, other, "개발팀")).getId();
  }

  private Document saveEdited(String title, Long updatedBy, Instant updatedAt) {
    return saveUpdatedAt(Document.create(spaceId, title, updatedBy), updatedAt);
  }

  // 저장하면 Auditing이 지금 시각을 넣으므로 저장한 뒤 SQL로 시각을 맞춤
  private Document saveUpdatedAt(Document doc, Instant at) {
    Document saved = documentRepository.saveAndFlush(doc);
    entityManager.createNativeQuery("update document set updated_at = :at where id = :id")
      .setParameter("at", at).setParameter("id", saved.getId()).executeUpdate();
    entityManager.refresh(saved);
    return saved;
  }

  private List<String> unreadTitles() {
    return documentRepository.findUnreadUpdates(me, since, 30, "개발팀").stream().map(Document::getTitle).toList();
  }

  // 다른 팀 프로젝트의 수정은 알림에 없음
  @Test
  void findUnreadUpdates_otherTeamProject_hidden() {
    Long otherTeamSpace = spaceRepository.save(Space.create("운영", null, dev.jkchappy.portal.space.SpaceKind.PAGE,
      dev.jkchappy.portal.space.SpaceSection.INTERNAL, other, "운영팀")).getId();
    Document doc = Document.create(otherTeamSpace, "운영팀 문서", other);
    saveUpdatedAt(doc, Instant.now().minusSeconds(60));
    saveEdited("개발팀 문서", other, Instant.now().minusSeconds(30));

    assertThat(unreadTitles()).containsExactly("개발팀 문서");
  }

  @Test
  void findUnreadUpdates_othersRecentEditsNotYetRead_newestFirst() {
    Instant now = Instant.now();
    saveEdited("오래된 수정", other, now.minus(20, ChronoUnit.DAYS));
    saveEdited("내 수정", me, now);
    saveEdited("어제 수정", other, now.minus(1, ChronoUnit.DAYS));
    saveEdited("방금 수정", other, now);
    Document deleted = saveEdited("삭제된 페이지", other, now);
    deleted.softDelete();
    documentRepository.saveAndFlush(deleted);

    assertThat(unreadTitles()).containsExactly("방금 수정", "어제 수정");
  }

  @Test
  void findUnreadUpdates_readAfterEdit_hidden_editedAgain_shown() {
    Instant edited = Instant.now().minus(1, ChronoUnit.HOURS);
    Document doc = saveEdited("회의록", other, edited);

    documentReadRepository.upsert(me, doc.getId(), edited.plusSeconds(60));
    assertThat(unreadTitles()).isEmpty();

    // 확인 뒤 다시 수정되면 다시 알림, 확인 시각은 같은 행을 덮어씀
    saveUpdatedAt(doc, edited.plusSeconds(120));
    assertThat(unreadTitles()).containsExactly("회의록");

    documentReadRepository.upsert(me, doc.getId(), edited.plusSeconds(180));
    assertThat(unreadTitles()).isEmpty();
    assertThat(documentReadRepository.count()).isEqualTo(1);
  }

  @Test
  void findUnreadUpdates_offProject_hidesEverything() {
    Document doc = saveEdited("회의록", other, Instant.now());
    documentMentionRepository.insert(doc.getId(), me, other, Instant.now());

    notificationSettingRepository.upsert(me, spaceId, "OFF");

    assertThat(unreadTitles()).isEmpty();
  }

  @Test
  void findUnreadUpdates_mentionProject_showsOnlyUnreadMentionsByOthers() {
    Instant now = Instant.now();
    saveEdited("그냥 수정", other, now);
    Document mentioned = saveEdited("언급된 페이지", other, now.minusSeconds(60));
    documentMentionRepository.insert(mentioned.getId(), me, other, now.minusSeconds(60));
    Document selfMention = saveEdited("내가 나를 언급", me, now);
    documentMentionRepository.insert(selfMention.getId(), me, me, now);
    notificationSettingRepository.upsert(me, spaceId, "MENTION");

    assertThat(unreadTitles()).containsExactly("언급된 페이지");
    assertThat(documentMentionRepository.findUnreadMentionedDocumentIds(me,
      List.of(mentioned.getId(), selfMention.getId()))).containsExactly(mentioned.getId());

    // 언급 뒤에 확인하면 사라지고, 확인 뒤 다른 사람이 수정만 하면 다시 뜨지 않음
    documentReadRepository.upsert(me, mentioned.getId(), now);
    saveUpdatedAt(mentioned, now.plusSeconds(60));
    assertThat(unreadTitles()).isEmpty();
  }

  @Test
  void findUnreadUpdates_allProject_mentionByOtherOnMyEdit_shown() {
    // 마지막 수정자가 나여도 다른 사람이 나를 언급했으면 알림
    Document doc = saveEdited("내가 고친 페이지", me, Instant.now());
    documentMentionRepository.insert(doc.getId(), me, other, Instant.now().minusSeconds(30));

    assertThat(unreadTitles()).containsExactly("내가 고친 페이지");
  }

  // 여러 프로젝트를 합쳐 최신순으로 제한하고, 수정·언급이 겹친 문서는 한 번만 나옴
  @Test
  void findUnreadUpdates_mergesProjectsWithLimit_withoutDuplicates() {
    Instant now = Instant.now();
    Long second = spaceRepository.save(Space.create("기획", null, dev.jkchappy.portal.space.SpaceKind.PAGE,
      dev.jkchappy.portal.space.SpaceSection.INTERNAL, other, "개발팀")).getId();
    saveEdited("4분 전", other, now.minusSeconds(240));
    saveUpdatedAt(Document.create(second, "3분 전", other), now.minusSeconds(180));
    saveEdited("2분 전", other, now.minusSeconds(120));
    // 수정은 오래됐지만 방금 언급되어 맨 위
    Document mentioned = saveUpdatedAt(Document.create(second, "언급", other), now.minusSeconds(300));
    documentMentionRepository.insert(mentioned.getId(), me, other, now);

    assertThat(documentRepository.findUnreadUpdates(me, since, 3, "개발팀")).extracting(Document::getTitle)
      .containsExactly("언급", "2분 전", "3분 전");
    assertThat(unreadTitles()).containsExactly("언급", "2분 전", "3분 전", "4분 전");
  }

  @Test
  void notificationSetting_upsertOverwrites() {
    notificationSettingRepository.upsert(me, spaceId, "OFF");
    notificationSettingRepository.upsert(me, spaceId, "MENTION");

    assertThat(notificationSettingRepository.findByMemberId(me)).singleElement()
      .extracting(NotificationSetting::getLevel).isEqualTo(NotificationLevel.MENTION);
  }
}
