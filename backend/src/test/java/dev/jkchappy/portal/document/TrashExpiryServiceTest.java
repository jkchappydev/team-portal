package dev.jkchappy.portal.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.attachment.FileStorage;
import dev.jkchappy.portal.form.FormTemplate;
import dev.jkchappy.portal.form.FormTemplateRepository;
import dev.jkchappy.portal.form.FormTemplateService;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

// 실제 DB에서 보관 기간이 지난 항목만 지워지는지 검증
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, TrashExpiryService.class, TrashService.class, FormTemplateService.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class TrashExpiryServiceTest {

  private static final Instant NOW = Instant.parse("2027-03-10T19:00:00Z");
  private static final Instant EXPIRED = NOW.minus(TrashRetention.PERIOD);
  private static final Instant RECENT = EXPIRED.plusSeconds(1);

  @Autowired
  private TrashExpiryService expiryService;

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private FormTemplateRepository formRepository;

  @MockitoSpyBean
  private TrashService trashService;

  @MockitoBean
  private FileStorage fileStorage;

  @MockitoBean
  private MemberService memberService;

  @MockitoBean
  private Clock clock;

  @BeforeEach
  void setUp() {
    when(clock.instant()).thenReturn(NOW);
  }

  private Space space(Instant deletedAt) {
    Space space = spaceRepository.save(Space.create("개발", null, 1L));
    Document home = documentRepository.save(Document.create(space.getId(), "개발", 1L));
    space.assignHomeDocument(home.getId());
    ReflectionTestUtils.setField(space, "deletedAt", deletedAt);
    return spaceRepository.save(space);
  }

  private Document page(Space space, Long parentId, Instant deletedAt) {
    Document doc = Document.create(space.getId(), "페이지", 1L);
    doc.placeUnder(parentId);
    ReflectionTestUtils.setField(doc, "deletedAt", deletedAt);
    return documentRepository.save(doc);
  }

  private FormTemplate form(Instant deletedAt) {
    FormTemplate form = FormTemplate.create("양식.docx", UUID.randomUUID().toString(), "application/octet-stream", 3L, 0, 1L);
    ReflectionTestUtils.setField(form, "deletedAt", deletedAt);
    return formRepository.save(form);
  }

  private boolean exists(Document doc) {
    return documentRepository.existsById(doc.getId());
  }

  @Test
  void purgeExpired_removesOnlyExpiredItems() {
    Space live = space(null);
    Space expiredSpace = space(EXPIRED);
    Space recentSpace = space(RECENT);
    Document livePage = page(live, null, null);
    Document expired = page(live, null, EXPIRED);
    Document hiddenChild = page(live, expired.getId(), null);
    // 상위보다 먼저 삭제된 하위 페이지도 만료 대상이라 상위와 겹쳐도 오류 없이 처리
    Document expiredChild = page(live, expired.getId(), EXPIRED.minusSeconds(60));
    Document recent = page(live, null, RECENT);
    // 최근 삭제한 프로젝트 안의 오래된 페이지는 프로젝트와 함께 유지
    Document insideRecentSpace = page(recentSpace, null, EXPIRED);
    FormTemplate liveForm = form(null);
    FormTemplate expiredForm = form(EXPIRED);
    FormTemplate recentForm = form(RECENT);

    expiryService.purgeExpired();

    assertThat(spaceRepository.existsById(expiredSpace.getId())).isFalse();
    assertThat(spaceRepository.existsById(recentSpace.getId())).isTrue();
    assertThat(exists(expired)).isFalse();
    assertThat(exists(hiddenChild)).isFalse();
    assertThat(exists(expiredChild)).isFalse();
    assertThat(exists(livePage)).isTrue();
    assertThat(exists(recent)).isTrue();
    assertThat(exists(insideRecentSpace)).isTrue();
    assertThat(formRepository.existsById(expiredForm.getId())).isFalse();
    assertThat(formRepository.existsById(liveForm.getId())).isTrue();
    assertThat(formRepository.existsById(recentForm.getId())).isTrue();
    verify(fileStorage).delete(expiredForm.getStoredName());
    verify(fileStorage, never()).delete(recentForm.getStoredName());
  }

  // 휴지통 화면에 보이지 않는 일정(WBS)은 남은 기간을 알릴 수 없어 자동 삭제하지 않음
  @Test
  void purgeExpired_keepsWbs() {
    Document wbs = page(space(null), null, EXPIRED);
    ReflectionTestUtils.setField(wbs, "kind", DocumentKind.WBS);
    documentRepository.save(wbs);

    expiryService.purgeExpired();

    assertThat(exists(wbs)).isTrue();
  }

  @Test
  void purgeExpired_continuesAfterFailure() {
    Space live = space(null);
    Document failing = page(live, null, EXPIRED.minusSeconds(60));
    Document next = page(live, null, EXPIRED);
    doThrow(new IllegalStateException("실패")).when(trashService).purgeDocument(failing.getId());

    expiryService.purgeExpired();

    assertThat(exists(failing)).isTrue();
    assertThat(exists(next)).isFalse();
    documentRepository.deleteById(failing.getId());
  }

  // 도입 후 30일이 지나기 전에는 오래전에 삭제한 항목도 지우지 않음
  @Test
  void purgeExpired_duringGracePeriod_keepsOldItems() {
    when(clock.instant()).thenReturn(TrashRetention.STARTED_AT.plusSeconds(3600));
    Document old = page(space(null), null, Instant.parse("2026-01-01T00:00:00Z"));
    FormTemplate oldForm = form(Instant.parse("2026-01-01T00:00:00Z"));

    expiryService.purgeExpired();

    assertThat(exists(old)).isTrue();
    assertThat(formRepository.existsById(oldForm.getId())).isTrue();
    verify(fileStorage, never()).delete(anyString());
  }
}
