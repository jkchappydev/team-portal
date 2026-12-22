package dev.jkchappy.portal.space;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.document.SharedDocumentRow;
import dev.jkchappy.portal.space.dto.SharedItemResponse;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class SpaceServiceTest {

  @Mock
  private SpaceRepository spaceRepository;

  @Mock
  private DocumentRepository documentRepository;

  @Mock
  private MemberRepository memberRepository;

  private SpaceService service() {
    return new SpaceService(spaceRepository, documentRepository);
  }

  @Test
  void delete_thenListExcludesSpace() {
    Space space = Space.create("개발", null, 1L);
    ReflectionTestUtils.setField(space, "id", 1L);
    when(spaceRepository.findById(1L)).thenReturn(Optional.of(space));
    when(spaceRepository.findVisible(null)).thenAnswer(inv -> space.isDeleted() ? List.of() : List.of(space));

    service().delete(1L);

    assertThat(space.isDeleted()).isTrue();
    assertThat(service().findAll()).isEmpty();
  }

  @Test
  void restore_unknownId_throwsNotFound() {
    when(spaceRepository.findById(99L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service().restore(99L))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  // 프로젝트를 만들면 같은 이름의 본문 페이지가 함께 생성되고 홈으로 연결됨
  @Test
  void create_alsoCreatesHomeDocument() {
    when(spaceRepository.save(org.mockito.ArgumentMatchers.any(Space.class))).thenAnswer(inv -> {
      Space saved = inv.getArgument(0);
      ReflectionTestUtils.setField(saved, "id", 5L);
      return saved;
    });
    when(documentRepository.save(org.mockito.ArgumentMatchers.any(dev.jkchappy.portal.document.Document.class)))
      .thenAnswer(inv -> {
        dev.jkchappy.portal.document.Document doc = inv.getArgument(0);
        ReflectionTestUtils.setField(doc, "id", 50L);
        return doc;
      });

    var result = service().create(new dev.jkchappy.portal.space.dto.SpaceCreateRequest("스쿨북스", null, null, null), 1L);

    assertThat(result.homeDocumentId()).isEqualTo(50L);
    org.mockito.Mockito.verify(documentRepository).save(org.mockito.ArgumentMatchers.argThat(
      d -> d.getSpaceId().equals(5L) && d.getTitle().equals("스쿨북스")));
  }

  // 이름 없이 만들면 하위 페이지처럼 "제목 없음"으로 만듦
  @Test
  void create_withoutName_usesDefaultTitle() {
    when(spaceRepository.save(org.mockito.ArgumentMatchers.any(Space.class))).thenAnswer(inv -> {
      Space saved = inv.getArgument(0);
      ReflectionTestUtils.setField(saved, "id", 5L);
      return saved;
    });
    when(documentRepository.save(org.mockito.ArgumentMatchers.any(dev.jkchappy.portal.document.Document.class)))
      .thenAnswer(inv -> inv.getArgument(0));

    var result = service().create(new dev.jkchappy.portal.space.dto.SpaceCreateRequest("  ", null, null, null), 1L);

    assertThat(result.name()).isEqualTo("제목 없음");
    org.mockito.Mockito.verify(documentRepository).save(org.mockito.ArgumentMatchers.argThat(
      d -> d.getTitle().equals("제목 없음")));
    // 종류를 고르지 않으면 프로젝트
    assertThat(result.kind()).isEqualTo("PROJECT");
  }

  // 사이드바에서 페이지를 고르면 최상위 페이지로 만들고 본문 페이지도 함께 생성
  @Test
  void create_pageKind_createsTopLevelPage() {
    when(spaceRepository.save(org.mockito.ArgumentMatchers.any(Space.class))).thenAnswer(inv -> inv.getArgument(0));
    when(documentRepository.save(org.mockito.ArgumentMatchers.any(dev.jkchappy.portal.document.Document.class)))
      .thenAnswer(inv -> {
        dev.jkchappy.portal.document.Document doc = inv.getArgument(0);
        ReflectionTestUtils.setField(doc, "id", 60L);
        return doc;
      });

    var result = service().create(new dev.jkchappy.portal.space.dto.SpaceCreateRequest(null, null, SpaceKind.PAGE, null), 1L);

    assertThat(result.kind()).isEqualTo("PAGE");
    assertThat(result.homeDocumentId()).isEqualTo(60L);
  }

  // 프로젝트 이름을 바꾸면 본문 페이지 제목도 같이 바뀜
  @Test
  void update_renamesHomeDocument() {
    Space space = Space.create("이전", null, 1L);
    ReflectionTestUtils.setField(space, "id", 5L);
    space.assignHomeDocument(50L);
    dev.jkchappy.portal.document.Document home = dev.jkchappy.portal.document.Document.create(5L, "이전", 1L);
    ReflectionTestUtils.setField(home, "id", 50L);
    when(spaceRepository.findById(5L)).thenReturn(Optional.of(space));
    when(documentRepository.findById(50L)).thenReturn(Optional.of(home));

    service().update(5L, new dev.jkchappy.portal.space.dto.SpaceRequest("새 이름", null));

    assertThat(space.getName()).isEqualTo("새 이름");
    assertThat(home.getTitle()).isEqualTo("새 이름");
  }

  // 프로젝트 목록의 아이콘은 본문 페이지 아이콘
  @Test
  void findAll_usesHomeDocumentIcon() {
    Space withIcon = Space.create("스쿨북스", null, 1L);
    ReflectionTestUtils.setField(withIcon, "id", 1L);
    withIcon.assignHomeDocument(10L);
    Space withoutIcon = Space.create("개발", null, 1L);
    ReflectionTestUtils.setField(withoutIcon, "id", 2L);
    withoutIcon.assignHomeDocument(20L);
    dev.jkchappy.portal.document.Document home = dev.jkchappy.portal.document.Document.create(1L, "스쿨북스", 1L);
    ReflectionTestUtils.setField(home, "id", 10L);
    home.changeIcon("🎯", 1L);
    dev.jkchappy.portal.document.Document plain = dev.jkchappy.portal.document.Document.create(2L, "개발", 1L);
    ReflectionTestUtils.setField(plain, "id", 20L);
    when(spaceRepository.findVisible(null)).thenReturn(List.of(withIcon, withoutIcon));
    when(documentRepository.countLiveBySpaceIds(List.of(1L, 2L))).thenReturn(List.of());
    when(documentRepository.findAllById(List.of(10L, 20L))).thenReturn(List.of(home, plain));

    var result = service().findAll();

    assertThat(result).extracting(dev.jkchappy.portal.space.dto.SpaceResponse::icon).containsExactly("🎯", null);
  }

  // 프로젝트 화면 커버는 본문 페이지의 커버 (없으면 null)
  @Test
  void findAll_includesHomeCover() {
    Space withCover = Space.create("스쿨북스", null, 1L);
    ReflectionTestUtils.setField(withCover, "id", 1L);
    withCover.assignHomeDocument(10L);
    Space plain = Space.create("개발", null, 1L);
    ReflectionTestUtils.setField(plain, "id", 2L);
    plain.assignHomeDocument(20L);
    dev.jkchappy.portal.document.Document home = dev.jkchappy.portal.document.Document.create(1L, "스쿨북스", 1L);
    ReflectionTestUtils.setField(home, "id", 10L);
    home.changeCover("att:3", 1L);
    dev.jkchappy.portal.document.Document blank = dev.jkchappy.portal.document.Document.create(2L, "개발", 1L);
    ReflectionTestUtils.setField(blank, "id", 20L);
    when(spaceRepository.findVisible(null)).thenReturn(List.of(withCover, plain));
    when(documentRepository.countLiveBySpaceIds(List.of(1L, 2L))).thenReturn(List.of());
    when(documentRepository.findAllById(List.of(10L, 20L))).thenReturn(List.of(home, blank));

    var result = service().findAll();

    assertThat(result.get(0).cover()).isEqualTo("att:3");
    assertThat(result.get(1).cover()).isNull();
  }

  // 내부 항목을 외부 구분 맨 앞으로 끌어 옮기면 구분이 바뀌고, 순서는 내부 → 외부로 이어 다시 매김
  @Test
  void move_toOtherSection_changesSectionAndInsertsAtIndex() {
    Space a = space(1L, "가 프로젝트", 0);
    Space b = space(2L, "나 프로젝트", 1);
    Space c = space(3L, "다 프로젝트", 2);
    c.changeSection(SpaceSection.EXTERNAL);
    when(spaceRepository.findById(1L)).thenReturn(Optional.of(a));
    when(spaceRepository.findByDeletedAtIsNullOrderBySortOrderAscNameAscIdAsc()).thenReturn(List.of(a, b, c));

    service().move(1L, 0, SpaceSection.EXTERNAL);

    assertThat(a.getSection()).isEqualTo(SpaceSection.EXTERNAL);
    assertThat(List.of(b, a, c)).extracting(Space::getSortOrder).containsExactly(0, 1, 2);
  }

  // 구분을 주지 않으면 지금 구분 안에서만 순서를 바꿈 (다른 구분 항목이 사이에 있어도 index는 같은 구분 기준)
  @Test
  void move_withinSection_usesIndexInsideSection() {
    Space a = space(1L, "가 프로젝트", 0);
    Space b = space(2L, "나 프로젝트", 1);
    Space c = space(3L, "다 프로젝트", 2);
    b.changeSection(SpaceSection.EXTERNAL);
    when(spaceRepository.findById(3L)).thenReturn(Optional.of(c));
    when(spaceRepository.findByDeletedAtIsNullOrderBySortOrderAscNameAscIdAsc()).thenReturn(List.of(a, b, c));

    service().move(3L, 0, null);

    assertThat(c.getSection()).isEqualTo(SpaceSection.INTERNAL);
    assertThat(List.of(c, a, b)).extracting(Space::getSortOrder).containsExactly(0, 1, 2);
  }

  // 외부 프로젝트 칸에서 만들면 외부 구분으로 생성
  @Test
  void create_withExternalSection_keepsSection() {
    when(spaceRepository.save(org.mockito.ArgumentMatchers.any(Space.class))).thenAnswer(inv -> {
      Space saved = inv.getArgument(0);
      ReflectionTestUtils.setField(saved, "id", 7L);
      return saved;
    });
    when(documentRepository.save(org.mockito.ArgumentMatchers.any(dev.jkchappy.portal.document.Document.class))).thenAnswer(inv -> inv.getArgument(0));

    var result = service().create(new dev.jkchappy.portal.space.dto.SpaceCreateRequest(null, null, SpaceKind.PROJECT, SpaceSection.EXTERNAL), 1L);

    assertThat(result.section()).isEqualTo("EXTERNAL");
  }

  private Space space(Long id, String name, int sortOrder) {
    Space space = Space.create(name, null, 1L);
    ReflectionTestUtils.setField(space, "id", id);
    space.changeSortOrder(sortOrder);
    return space;
  }

  // 맨 위 최상위 페이지를 맨 아래로 끌어 내리면 나머지가 한 칸씩 올라감
  @Test
  void move_toBottom_reordersAll() {
    Space a = space(1L, "양식", 0);
    Space b = space(2L, "스쿨북스", 1);
    Space c = space(3L, "인생서가", 2);
    when(spaceRepository.findById(1L)).thenReturn(Optional.of(a));
    when(spaceRepository.findByDeletedAtIsNullOrderBySortOrderAscNameAscIdAsc()).thenReturn(List.of(a, b, c));

    service().move(1L, 2, null);

    assertThat(List.of(b, c, a)).extracting(Space::getSortOrder).containsExactly(0, 1, 2);
  }

  @Test
  void move_indexOutOfRange_placesLast() {
    Space a = space(1L, "양식", 0);
    Space b = space(2L, "스쿨북스", 1);
    when(spaceRepository.findById(2L)).thenReturn(Optional.of(b));
    when(spaceRepository.findByDeletedAtIsNullOrderBySortOrderAscNameAscIdAsc()).thenReturn(List.of(a, b));

    service().move(2L, 0, null);

    assertThat(b.getSortOrder()).isEqualTo(0);
    assertThat(a.getSortOrder()).isEqualTo(1);
  }

  @Test
  void move_deletedSpace_throwsNotFound() {
    Space a = space(1L, "양식", 0);
    a.softDelete();
    when(spaceRepository.findById(1L)).thenReturn(Optional.of(a));

    assertThatThrownBy(() -> service().move(1L, 0, null))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  // 새 최상위 페이지는 사이드바 맨 아래 순서
  @Test
  void create_appendsAfterLastSpace() {
    // 지금 가장 큰 순서가 4면 새 페이지는 5
    when(spaceRepository.findMaxLiveSortOrder()).thenReturn(4);
    when(spaceRepository.save(org.mockito.ArgumentMatchers.any(Space.class))).thenAnswer(inv -> {
      Space saved = inv.getArgument(0);
      ReflectionTestUtils.setField(saved, "id", 9L);
      return saved;
    });
    when(documentRepository.save(org.mockito.ArgumentMatchers.any(dev.jkchappy.portal.document.Document.class)))
      .thenAnswer(inv -> inv.getArgument(0));
    org.mockito.ArgumentCaptor<Space> saved = org.mockito.ArgumentCaptor.forClass(Space.class);

    service().create(new dev.jkchappy.portal.space.dto.SpaceCreateRequest("새 페이지", null, null, null), 1L);

    org.mockito.Mockito.verify(spaceRepository).save(saved.capture());
    assertThat(saved.getValue().getSortOrder()).isEqualTo(5);
  }

  // 개발자는 팀원이 아직 없는 신설 팀도 고를 수 있고, 팀 목록에 없는 팀은 고를 수 없음
  @Test
  void findAll_developerCanPickListedTeamWithoutMembers() {
    Member developer = Member.create("개발자");
    developer.grantDeveloper();
    developer.changeTeam("개발팀");
    when(memberRepository.findById(1L)).thenReturn(Optional.of(developer));
    when(spaceRepository.findVisible("신설팀")).thenReturn(List.of());
    SpaceService service = new SpaceService(spaceRepository, documentRepository, memberRepository, new TeamService("개발팀,신설팀"));

    assertThat(service.findAll(1L, "신설팀")).isEmpty();
    assertThatThrownBy(() -> service.findAll(1L, "없는팀"))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  // 팀이 정해지지 않은 사람은 프로젝트가 보이지 않고 새로 만들 수도 없음 (팀 없는 공통 프로젝트는 두지 않음)
  @Test
  void memberWithoutTeam_seesNothingAndCannotCreate() {
    Member noTeam = Member.create("팀 없음");
    when(memberRepository.findById(2L)).thenReturn(Optional.of(noTeam));
    SpaceService service = new SpaceService(spaceRepository, documentRepository, memberRepository, new TeamService("개발팀"));

    assertThat(service.findAll(2L, null)).isEmpty();
    assertThatThrownBy(() -> service.create(new dev.jkchappy.portal.space.dto.SpaceCreateRequest("새 프로젝트", null, null, null), 2L, null))
      .isInstanceOfSatisfying(BusinessException.class,
        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
  }

  private record Row(Long getId, Long getSpaceId, Long getParentId, String getTitle, String getIcon, String getKind)
    implements SharedDocumentRow {
  }

  private Space teamSpace(long id, String name, String team, long homeId) {
    Space space = Space.create(name, null, SpaceKind.PROJECT, SpaceSection.INTERNAL, 1L, team);
    ReflectionTestUtils.setField(space, "id", id);
    space.assignHomeDocument(homeId);
    return space;
  }

  // 프로젝트 하나 조회 (팀과 무관), 지운 프로젝트는 없음으로
  @Test
  void findOne_returnsLiveSpaceAndRejectsDeleted() {
    Space space = teamSpace(10L, "앱", "개발팀", 100L);
    when(spaceRepository.findById(10L)).thenReturn(Optional.of(space));
    when(documentRepository.countLiveBySpaceIds(List.of(10L))).thenReturn(List.<Object[]>of(new Object[] {10L, 3L}));
    when(documentRepository.findById(100L)).thenReturn(Optional.empty());

    assertThat(service().findOne(10L).documentCount()).isEqualTo(3L);
    space.softDelete();
    assertThatThrownBy(() -> service().findOne(10L))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  // 관리자가 다른 팀을 보고 있어도 그 팀 팀원이 아닌 본인이 지정된 것만 조회
  @Test
  void findShared_adminViewingOtherTeam_usesOwnMemberId() {
    Member admin = Member.create("관리자");
    admin.changeTeam("기획팀");
    ReflectionTestUtils.setField(admin, "admin", true);
    when(memberRepository.findById(1L)).thenReturn(Optional.of(admin));
    SpaceService service = new SpaceService(spaceRepository, documentRepository, memberRepository, new TeamService("기획팀,개발팀"));

    assertThat(service.findShared(1L, "개발팀")).isEmpty();

    org.mockito.Mockito.verify(documentRepository).findSharedWithMember(1L, "기획팀", "개발팀", SpaceService.SHARED_LIMIT);
  }

  // 소속 팀이 없는 사람도 본인이 지정된 것은 조회
  @Test
  void findShared_memberWithoutTeam_isQueried() {
    when(memberRepository.findById(1L)).thenReturn(Optional.of(Member.create("소속 없음")));
    SpaceService service = new SpaceService(spaceRepository, documentRepository, memberRepository, new TeamService("기획팀"));

    assertThat(service.findShared(1L, null)).isEmpty();

    org.mockito.Mockito.verify(documentRepository).findSharedWithMember(1L, "", "", SpaceService.SHARED_LIMIT);
  }

  // 다른 팀이 담당자로 지정한 프로젝트·페이지: 상위가 이미 공유된 하위 페이지는 빼고 프로젝트 이름순, 프로젝트(본문) 먼저
  @Test
  void findShared_hidesPagesUnderSharedParent() {
    Member planner = Member.create("기획 담당");
    planner.changeTeam("기획팀");
    when(memberRepository.findById(1L)).thenReturn(Optional.of(planner));
    Space app = teamSpace(10L, "나 앱", "개발팀", 100L);
    Space site = teamSpace(20L, "가 사이트", "운영팀", 200L);
    when(documentRepository.findSharedWithMember(1L, "기획팀", "기획팀", SpaceService.SHARED_LIMIT)).thenReturn(List.of(
      new Row(100L, 10L, null, "나 앱", null, "PAGE"),
      new Row(101L, 10L, null, "앱 하위", null, "PAGE"),
      new Row(201L, 20L, null, "설계", null, "PAGE"),
      new Row(202L, 20L, 201L, "설계 하위", null, "PAGE"),
      new Row(203L, 20L, null, "일정", null, "PAGE")));
    when(spaceRepository.findAllById(List.of(10L, 20L))).thenReturn(List.of(app, site));
    when(documentRepository.findLiveParentIds(List.of(10L, 20L))).thenReturn(List.of(
      new Object[] {101L, null}, new Object[] {201L, null}, new Object[] {202L, 201L}, new Object[] {203L, null}));
    when(documentRepository.countLiveBySpaceIds(List.of(10L, 20L))).thenReturn(List.of());
    when(documentRepository.findAllById(org.mockito.ArgumentMatchers.anyList())).thenReturn(List.<Document>of());
    SpaceService service = new SpaceService(spaceRepository, documentRepository, memberRepository, new TeamService("기획팀,개발팀,운영팀"));

    List<SharedItemResponse> items = service.findShared(1L, null);

    assertThat(items).extracting(SharedItemResponse::documentId).containsExactly(201L, 203L, 100L);
    assertThat(items).extracting(SharedItemResponse::team).containsExactly("운영팀", "운영팀", "개발팀");
    assertThat(items.get(2).home()).isTrue();
    assertThat(items.get(2).space().homeDocumentId()).isEqualTo(100L);
  }
}
