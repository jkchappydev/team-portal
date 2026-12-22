package dev.jkchappy.portal.document.property;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.document.SharedDocumentRow;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.space.SpaceKind;
import dev.jkchappy.portal.space.SpaceSection;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import jakarta.persistence.EntityManager;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class DocumentPropertyRepositoryTest {

  @Autowired
  private DocumentPropertyRepository propertyRepository;

  @Autowired
  private DocumentRepository documentRepository;

  @Autowired
  private SpaceRepository spaceRepository;

  @Autowired
  private EntityManager entityManager;

  @Autowired
  private MemberRepository memberRepository;

  // 페이지(프로젝트에 속함)를 하나 만들어 둠
  private Document savedDocument() {
    Space space = spaceRepository.save(Space.create("개발", null, 1L));
    return documentRepository.save(Document.create(space.getId(), "회의록", 1L));
  }

  // 표시 순서대로 조회하고 값·종류가 그대로 다시 읽힘
  @Test
  void findByDocument_ordersBySortOrder() {
    Document doc = savedDocument();
    propertyRepository.save(DocumentProperty.create(doc.getId(), "마감", PropertyType.DATE, "2026-11-30", 1));
    propertyRepository.save(DocumentProperty.create(doc.getId(), "담당자", PropertyType.PERSON, "3,1", 0));
    entityManager.flush();
    entityManager.clear();

    List<DocumentProperty> properties = propertyRepository.findByDocumentIdOrderBySortOrderAscIdAsc(doc.getId());

    assertThat(properties).extracting(DocumentProperty::getName).containsExactly("담당자", "마감");
    assertThat(properties.getFirst().getType()).isEqualTo(PropertyType.PERSON);
    assertThat(properties.getFirst().getValue()).isEqualTo("3,1");
  }

  // 기본 속성 표시는 처음 한 번만 바뀜 (두 번째 요청은 0행)
  @Test
  void markPropertiesInitialized_onlyOnce() {
    Document doc = savedDocument();
    entityManager.flush();

    assertThat(documentRepository.markPropertiesInitialized(doc.getId())).isEqualTo(1);
    assertThat(documentRepository.markPropertiesInitialized(doc.getId())).isEqualTo(0);
    assertThat(documentRepository.findById(doc.getId()).orElseThrow().isPropertiesInitialized()).isTrue();
  }

  private Member member(String name, String team) {
    Member member = Member.create(name);
    member.changeTeam(team);
    return memberRepository.save(member);
  }

  private Document teamPage(String team, String title) {
    Space space = spaceRepository.save(Space.create(team + " 프로젝트", null, SpaceKind.PROJECT, SpaceSection.INTERNAL, 1L, team));
    return documentRepository.save(Document.create(space.getId(), title, 1L));
  }

  // 사람 속성 값의 팀원이 지정 목록에 들어가고, 값이 바뀌면 다시 만든 목록만 남음 (없는 팀원 id는 건너뜀)
  @Test
  void fillPeople_followsPersonValues() {
    Long a = member("가팀원", "기획팀").getId();
    Long b = member("나팀원", "기획팀").getId();
    Document doc = savedDocument();
    DocumentProperty assignee = propertyRepository.save(
      DocumentProperty.create(doc.getId(), "담당자", PropertyType.PERSON, a + "," + b + ",999999", 0));
    propertyRepository.save(DocumentProperty.create(doc.getId(), "메모", PropertyType.TEXT, String.valueOf(a), 1));

    propertyRepository.clearPeople(doc.getId());
    propertyRepository.fillPeople(doc.getId());
    assertThat(people(doc.getId())).containsExactlyInAnyOrder(a, b);

    assignee.changeValue(String.valueOf(b));
    propertyRepository.clearPeople(doc.getId());
    propertyRepository.fillPeople(doc.getId());
    assertThat(people(doc.getId())).containsExactly(b);
  }

  // 다른 팀 페이지 중 본인이 지정된 것만 (자기 팀·지운 페이지·동료만 지정된 페이지는 빠짐)
  @Test
  void findSharedWithMember_returnsOnlyOwnAssignmentsInOtherTeams() {
    Long planner = member("기획 담당", "기획팀").getId();
    Long colleague = member("기획 동료", "기획팀").getId();
    Document shared = teamPage("개발팀", "화면 설계");
    Document colleagueOnly = teamPage("개발팀", "동료 문서");
    Document own = teamPage("기획팀", "기획팀 문서");
    Document trashed = teamPage("개발팀", "지운 문서");
    trashed.softDelete();
    assign(shared, String.valueOf(planner));
    assign(colleagueOnly, String.valueOf(colleague));
    assign(own, String.valueOf(planner));
    assign(trashed, String.valueOf(planner));
    entityManager.flush();

    List<SharedDocumentRow> rows = documentRepository.findSharedWithMember(planner, "기획팀", "기획팀", 200);

    // 같은 팀 동료가 지정된 페이지는 보이지 않음
    assertThat(rows).extracting(SharedDocumentRow::getTitle).containsExactly("화면 설계");
    assertThat(rows.getFirst().getSpaceId()).isEqualTo(shared.getSpaceId());
    // 그 팀을 보고 있으면 팀 프로젝트 목록에 이미 있으므로 제외
    assertThat(documentRepository.findSharedWithMember(planner, "기획팀", "개발팀", 200)).isEmpty();
    // 소속 팀이 없으면 지정된 모든 팀의 페이지
    assertThat(documentRepository.findSharedWithMember(planner, "", "", 200))
      .extracting(SharedDocumentRow::getTitle).containsExactlyInAnyOrder("화면 설계", "기획팀 문서");
  }

  private void assign(Document doc, String people) {
    propertyRepository.save(DocumentProperty.create(doc.getId(), "담당자", PropertyType.PERSON, people, 0));
    propertyRepository.fillPeople(doc.getId());
  }

  @SuppressWarnings("unchecked")
  private List<Long> people(Long documentId) {
    return ((List<Number>) entityManager.createNativeQuery("select member_id from document_person where document_id = :id")
      .setParameter("id", documentId).getResultList()).stream().map(Number::longValue).toList();
  }
}
