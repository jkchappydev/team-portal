package dev.jkchappy.portal.link;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.link.dto.LinkRequest;
import dev.jkchappy.portal.link.dto.LinkResponse;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Autowired;

@Service
public class SidebarLinkService {

  private final SidebarLinkRepository linkRepository;
  private final MemberRepository memberRepository;
  private final TeamService teamService;

  public SidebarLinkService(SidebarLinkRepository linkRepository) { this(linkRepository, null, null); }
  @Autowired
  public SidebarLinkService(SidebarLinkRepository linkRepository, MemberRepository memberRepository, TeamService teamService) {
    this.linkRepository = linkRepository;
    this.memberRepository = memberRepository;
    this.teamService = teamService;
  }

  @Transactional(readOnly = true)
  public List<LinkResponse> findAll(Long userId, String requestedTeam) {
    String team = visibleTeam(userId, requestedTeam);
    // 팀이 정해지지 않은 사람에게는 보이는 링크가 없음
    if (memberRepository != null && team == null) return List.of();
    return linkRepository.findVisible(team).stream().map(LinkResponse::from).toList();
  }

  // 새 링크는 목록 맨 아래
  @Transactional
  public LinkResponse create(LinkRequest request, Long userId, String requestedTeam) {
    URI uri = normalize(request.url());
    String title = request.title().trim();
    String icon = normalizeIcon(request.icon());
    String team = visibleTeam(userId, requestedTeam);
    // 링크는 팀 소속으로만 만듦 (팀 없는 공통 링크는 두지 않음)
    if (memberRepository != null && team == null) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "소속 팀이 없어 만들 수 없습니다. 부서원 관리에서 팀을 정해 주세요.");
    }
    int sortOrder = linkRepository.findMaxTeamSortOrder(team) + 1;
    return LinkResponse.from(linkRepository.save(
      SidebarLink.create(title, uri.toString(), icon, normalizeAccountInfo(request.accountInfo()), sortOrder, userId, team)));
  }

  public LinkResponse create(LinkRequest request, Long userId) { return create(request, userId, null); }

  // 계정 정보는 선택값, 앞뒤 공백만 지우고 비어 있으면 없음 (줄바꿈은 유지)
  static String normalizeAccountInfo(String raw) {
    if (raw == null || raw.isBlank()) return null;
    return raw.strip();
  }

  // 아이콘은 선택값, 짧은 이모지 글자만 허용 (주소·업로드 이미지 형식은 거부)
  static String normalizeIcon(String raw) {
    if (raw == null || raw.isBlank()) return null;
    String icon = raw.trim();
    if (icon.length() > 32 || icon.contains(":") || icon.contains("/")) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이모지만 아이콘으로 쓸 수 있습니다.");
    }
    return icon;
  }

  // 제목·주소·아이콘·계정 정보를 한 번에 수정 (주소·아이콘 검사는 추가할 때와 같음)
  @Transactional
  public LinkResponse update(Long id, LinkRequest request) {
    SidebarLink link = getLink(id);
    URI uri = normalize(request.url());
    link.change(request.title().trim(), uri.toString(), normalizeIcon(request.icon()),
      normalizeAccountInfo(request.accountInfo()));
    return LinkResponse.from(link);
  }

  // 끌어 옮긴 링크를 index 위치에 끼워 넣고 0부터 다시 번호를 매김
  @Transactional
  public void move(Long id, int index) {
    SidebarLink target = getLink(id);
    List<SidebarLink> links = new ArrayList<>(linkRepository.findAllByOrderBySortOrderAscIdAsc()
      .stream().filter(l -> !l.getId().equals(id)).toList());
    links.add(Math.clamp(index, 0, links.size()), target);
    for (int i = 0; i < links.size(); i++) {
      links.get(i).changeSortOrder(i);
    }
  }

  @Transactional
  public void delete(Long id) {
    linkRepository.delete(getLink(id));
  }

  // http·https 주소만 허용 (앞에 http가 빠져 있으면 https로)
  static URI normalize(String raw) {
    String value = raw.trim();
    if (!value.matches("(?i)^[a-z][a-z0-9+.-]*://.*")) {
      value = "https://" + value;
    }
    URI uri;
    try {
      uri = new URI(value);
    } catch (URISyntaxException e) {
      throw new BusinessException(ErrorCode.INVALID_INPUT);
    }
    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
    boolean web = scheme.equals("http") || scheme.equals("https");
    if (!web || uri.getHost() == null || uri.getHost().isBlank()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT);
    }
    return uri;
  }

  private SidebarLink getLink(Long id) {
    return linkRepository.findById(id).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
  }

  private String visibleTeam(Long userId, String requestedTeam) {
    if (memberRepository == null || userId == null) return null;
    var member = memberRepository.findById(userId).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    if (member.isAdmin() || member.isDeveloper()) {
      if (requestedTeam == null || requestedTeam.isBlank()) return member.getTeam();
      if (teamService == null || !teamService.exists(requestedTeam)) {
        throw new BusinessException(ErrorCode.INVALID_INPUT, "등록된 팀만 선택할 수 있습니다.");
      }
      return requestedTeam;
    }
    return member.getTeam();
  }
}
