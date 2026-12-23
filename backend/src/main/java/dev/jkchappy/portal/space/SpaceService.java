package dev.jkchappy.portal.space;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.document.SharedDocumentRow;
import dev.jkchappy.portal.space.dto.SharedItemResponse;
import dev.jkchappy.portal.space.dto.SpaceCreateRequest;
import dev.jkchappy.portal.space.dto.SpaceRequest;
import dev.jkchappy.portal.space.dto.SpaceResponse;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Set;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Autowired;

@Service
public class SpaceService {

  private final SpaceRepository spaceRepository;
  private final DocumentRepository documentRepository;
  private final MemberRepository memberRepository;
  private final TeamService teamService;

  public SpaceService(SpaceRepository spaceRepository, DocumentRepository documentRepository) {
    this(spaceRepository, documentRepository, null, null);
  }
  @Autowired
  public SpaceService(SpaceRepository spaceRepository, DocumentRepository documentRepository, MemberRepository memberRepository,
    TeamService teamService) {
    this.spaceRepository = spaceRepository;
    this.documentRepository = documentRepository;
    this.memberRepository = memberRepository;
    this.teamService = teamService;
  }

  // 삭제되지 않은 공간을 문서 수와 함께 조회
  @Transactional(readOnly = true)
  public List<SpaceResponse> findAll(Long userId, String requestedTeam) {
    String team = visibleTeam(userId, requestedTeam);
    // 팀이 정해지지 않은 사람에게는 보이는 프로젝트가 없음
    if (memberRepository != null && team == null) return List.of();
    List<Space> spaces = spaceRepository.findVisible(team);
    if (spaces.isEmpty()) {
      return List.of();
    }
    Map<Long, Long> counts = new HashMap<>();
    documentRepository.countLiveBySpaceIds(spaces.stream().map(Space::getId).toList())
      .forEach(row -> counts.put((Long) row[0], (Long) row[1]));
    // 프로젝트 아이콘·커버는 본문 페이지 값을 사용
    Map<Long, Document> homes = new HashMap<>();
    documentRepository.findAllById(spaces.stream().map(Space::getHomeDocumentId)
        .filter(Objects::nonNull).toList())
      .forEach(home -> homes.put(home.getId(), home));
    return spaces.stream()
      .map(s -> SpaceResponse.from(s, counts.getOrDefault(s.getId(), 0L), homes.get(s.getHomeDocumentId())))
      .toList();
  }

  public List<SpaceResponse> findAll() { return findAll(null, null); }

  // 프로젝트 하나 (다른 팀 프로젝트도: 공유받은 페이지의 상단 경로에서 원래 프로젝트를 열 때)
  @Transactional(readOnly = true)
  public SpaceResponse findOne(Long id) {
    Space space = getLiveSpace(id);
    long count = documentRepository.countLiveBySpaceIds(List.of(id)).stream()
      .mapToLong(row -> (Long) row[1]).findFirst().orElse(0L);
    Document home = space.getHomeDocumentId() == null ? null
      : documentRepository.findById(space.getHomeDocumentId()).orElse(null);
    return SpaceResponse.from(space, count, home);
  }

  // 공유된 프로젝트로 보일 최대 페이지 수
  static final int SHARED_LIMIT = 200;

  // 다른 팀 프로젝트·페이지 중 본인이 사람 속성(담당자 등)에 지정된 것 (상위가 이미 공유됐으면 상위만, 프로젝트 이름순)
  @Transactional(readOnly = true)
  public List<SharedItemResponse> findShared(Long userId, String requestedTeam) {
    // 소속 팀이 없는 사람도 지정된 것은 볼 수 있음
    String ownTeam = memberRepository.findById(userId)
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND)).getTeam();
    List<SharedDocumentRow> rows = documentRepository.findSharedWithMember(userId, Objects.requireNonNullElse(ownTeam, ""),
      Objects.requireNonNullElse(visibleTeam(userId, requestedTeam), ""), SHARED_LIMIT);
    if (rows.isEmpty()) return List.of();
    List<Long> spaceIds = rows.stream().map(SharedDocumentRow::getSpaceId).distinct().toList();
    Map<Long, Space> spaces = new HashMap<>();
    spaceRepository.findAllById(spaceIds).forEach(space -> spaces.put(space.getId(), space));
    Map<Long, Long> parents = new HashMap<>();
    documentRepository.findLiveParentIds(spaceIds).forEach(row -> parents.put((Long) row[0], (Long) row[1]));
    Set<Long> shared = new HashSet<>();
    rows.forEach(row -> shared.add(row.getId()));
    Map<Long, Long> counts = new HashMap<>();
    documentRepository.countLiveBySpaceIds(spaceIds).forEach(row -> counts.put((Long) row[0], (Long) row[1]));
    Map<Long, Document> homes = new HashMap<>();
    documentRepository.findAllById(spaces.values().stream().map(Space::getHomeDocumentId).filter(Objects::nonNull).toList())
      .forEach(home -> homes.put(home.getId(), home));
    return rows.stream()
      .filter(row -> spaces.containsKey(row.getSpaceId()) && !underSharedParent(row, spaces.get(row.getSpaceId()), parents, shared))
      .map(row -> {
        Space space = spaces.get(row.getSpaceId());
        boolean home = space.isHomeDocument(row.getId());
        return new SharedItemResponse(row.getId(), home ? space.getName() : row.getTitle(), row.getIcon(), row.getKind(), home,
          space.getTeam(), SpaceResponse.from(space, counts.getOrDefault(space.getId(), 0L), homes.get(space.getHomeDocumentId())));
      })
      .sorted(Comparator.comparing((SharedItemResponse item) -> item.space().name())
        .thenComparing(item -> item.space().id())
        .thenComparing(item -> !item.home())
        .thenComparing(item -> item.title() == null ? "" : item.title())
        .thenComparing(SharedItemResponse::documentId))
      .toList();
  }

  // 상위 페이지(최상위 바로 아래 페이지는 본문 페이지)가 이미 공유됐는지 (그러면 상위 아래에서 열 수 있으니 따로 보이지 않음)
  private static boolean underSharedParent(SharedDocumentRow row, Space space, Map<Long, Long> parents, Set<Long> shared) {
    if (space.isHomeDocument(row.getId())) return false;
    if (space.getHomeDocumentId() != null && shared.contains(space.getHomeDocumentId())) return true;
    Long parent = parents.get(row.getId());
    // 끊어진 상하위 관계로 끝없이 돌지 않게 횟수 제한
    for (int depth = 0; parent != null && depth < 100; depth++) {
      if (shared.contains(parent)) return true;
      parent = parents.get(parent);
    }
    return false;
  }

  // 프로젝트와 같은 이름의 본문 페이지를 함께 생성 (이름이 없으면 하위 페이지처럼 "제목 없음")
  @Transactional
  public SpaceResponse create(SpaceCreateRequest request, Long userId, String requestedTeam) {
    String name = request.name() == null || request.name().isBlank()
      ? Document.DEFAULT_TITLE : request.name().trim();
    String team = visibleTeam(userId, requestedTeam);
    requireTeam(team);
    Space space = Space.create(name, request.description(), request.kind(), request.section(), userId, team);
    // 새 최상위 페이지는 사이드바 맨 아래
    space.changeSortOrder(spaceRepository.findMaxLiveSortOrder() + 1);
    Space saved = spaceRepository.save(space);
    Document home = documentRepository.save(Document.create(saved.getId(), name, userId));
    saved.assignHomeDocument(home.getId());
    return SpaceResponse.from(saved, 0, home);
  }

  public SpaceResponse create(SpaceCreateRequest request, Long userId) { return create(request, userId, null); }

  // 사이드바에서 끌어 옮긴 최상위 항목을 section 목록의 index 위치에 끼워 넣음 (section이 없으면 지금 구분 안에서)
  // 순서는 내부 → 외부 순으로 이어 0부터 다시 번호를 매김
  @Transactional
  public void move(Long id, int index, SpaceSection section) {
    Space target = getLiveSpace(id);
    if (section != null) {
      target.changeSection(section);
    }
    List<Space> others = spaceRepository.findByDeletedAtIsNullOrderBySortOrderAscNameAscIdAsc()
      .stream().filter(s -> !s.getId().equals(id)).toList();
    List<Space> ordered = new ArrayList<>();
    for (SpaceSection each : SpaceSection.values()) {
      List<Space> inSection = new ArrayList<>(others.stream().filter(s -> s.getSection() == each).toList());
      if (each == target.getSection()) {
        inSection.add(Math.clamp(index, 0, inSection.size()), target);
      }
      ordered.addAll(inSection);
    }
    for (int i = 0; i < ordered.size(); i++) {
      ordered.get(i).changeSortOrder(i);
    }
  }

  // 프로젝트는 팀 소속으로만 만듦 (팀 없는 공통 프로젝트는 두지 않음)
  private void requireTeam(String team) {
    if (memberRepository != null && team == null) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "소속 팀이 없어 만들 수 없습니다. 부서원 관리에서 팀을 정해 주세요.");
    }
  }

  private String visibleTeam(Long userId, String requestedTeam) {
    if (memberRepository == null || teamService == null || userId == null) return null;
    var member = memberRepository.findById(userId).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    return teamService.resolve(member, requestedTeam);
  }

  // 이름 변경 시 본문 페이지 제목도 같이 맞춤
  @Transactional
  public SpaceResponse update(Long id, SpaceRequest request) {
    Space space = getLiveSpace(id);
    String name = request.name().trim();
    space.change(name, request.description());
    Document home = space.getHomeDocumentId() == null ? null
      : documentRepository.findById(space.getHomeDocumentId()).orElse(null);
    if (home != null) {
      home.changeTitle(name);
    }
    long count = documentRepository.countLiveBySpaceIds(List.of(id)).stream()
      .mapToLong(row -> (Long) row[1]).sum();
    return SpaceResponse.from(space, count, home);
  }

  // 하위 문서는 그대로 두고 공간만 삭제 처리
  @Transactional
  public void delete(Long id) {
    getLiveSpace(id).softDelete();
    documentRepository.rehomeHiddenSchedules();
  }

  @Transactional
  public void restore(Long id) {
    Space space = spaceRepository.findById(id)
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    space.restore();
    documentRepository.rehomeHiddenSchedules();
  }

  private Space getLiveSpace(Long id) {
    return spaceRepository.findById(id)
      .filter(s -> !s.isDeleted())
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
  }
}
