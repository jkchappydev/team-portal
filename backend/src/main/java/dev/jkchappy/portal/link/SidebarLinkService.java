package dev.jkchappy.portal.link;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.link.dto.LinkAccountResponse;
import dev.jkchappy.portal.link.dto.LinkRequest;
import dev.jkchappy.portal.link.dto.LinkResponse;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.member.TeamService;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Autowired;

@Service
public class SidebarLinkService {

  private final SidebarLinkRepository linkRepository;
  private final MemberRepository memberRepository;
  private final TeamService teamService;
  private final AccountInfoCipher accountInfoCipher;

  public SidebarLinkService(SidebarLinkRepository linkRepository, AccountInfoCipher accountInfoCipher) {
    this(linkRepository, null, null, accountInfoCipher);
  }
  @Autowired
  public SidebarLinkService(SidebarLinkRepository linkRepository, MemberRepository memberRepository, TeamService teamService,
    AccountInfoCipher accountInfoCipher) {
    this.linkRepository = linkRepository;
    this.memberRepository = memberRepository;
    this.teamService = teamService;
    this.accountInfoCipher = accountInfoCipher;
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
      SidebarLink.create(title, uri.toString(), icon, encryptAccountInfo(request.accountInfo()), sortOrder, userId, team)));
  }

  public LinkResponse create(LinkRequest request, Long userId) { return create(request, userId, null); }

  // 계정 정보는 선택값, 앞뒤 공백만 지우고 비어 있으면 없음 (줄바꿈은 유지)
  static String normalizeAccountInfo(String raw) {
    if (raw == null || raw.isBlank()) return null;
    return raw.strip();
  }

  // 정리한 계정 정보를 암호화해 저장 값으로 (없으면 없음)
  private String encryptAccountInfo(String raw) {
    return accountInfoCipher.encrypt(normalizeAccountInfo(raw));
  }

  // 링크 하나의 계정 정보 (팝업·수정 창을 열 때만 조회, 보고 있는 팀의 링크가 아니면 없는 것으로 처리)
  @Transactional(readOnly = true)
  public LinkAccountResponse findAccountInfo(Long id, Long userId, String requestedTeam) {
    SidebarLink link = getTeamLink(id, userId, requestedTeam);
    return new LinkAccountResponse(accountInfoCipher.decrypt(link.getAccountInfo()));
  }

  // 보고 있는 팀의 링크만 다룸 (다른 팀 링크는 없는 것으로 처리해 조회·수정·이동·삭제를 막음)
  private SidebarLink getTeamLink(Long id, Long userId, String requestedTeam) {
    SidebarLink link = getLink(id);
    if (memberRepository != null && !Objects.equals(link.getTeam(), visibleTeam(userId, requestedTeam))) {
      throw new BusinessException(ErrorCode.NOT_FOUND);
    }
    return link;
  }

  // 암호화 전에 평문으로 저장된 계정 정보를 암호화 (바꾼 건수)
  @Transactional
  public int encryptPlainAccountInfo() {
    List<SidebarLink> plain = linkRepository.findPlainAccountInfo();
    plain.forEach(link -> link.replaceStoredAccountInfo(accountInfoCipher.encrypt(link.getAccountInfo())));
    return plain.size();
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
  public LinkResponse update(Long id, LinkRequest request, Long userId, String requestedTeam) {
    SidebarLink link = getTeamLink(id, userId, requestedTeam);
    URI uri = normalize(request.url());
    link.change(request.title().trim(), uri.toString(), normalizeIcon(request.icon()),
      encryptAccountInfo(request.accountInfo()));
    return LinkResponse.from(link);
  }

  // 끌어 옮긴 링크를 같은 팀 목록의 index 위치에 끼워 넣고 0부터 다시 번호를 매김
  @Transactional
  public void move(Long id, int index, Long userId, String requestedTeam) {
    SidebarLink target = getTeamLink(id, userId, requestedTeam);
    List<SidebarLink> links = new ArrayList<>(linkRepository.findVisible(target.getTeam())
      .stream().filter(l -> !l.getId().equals(id)).toList());
    links.add(Math.clamp(index, 0, links.size()), target);
    for (int i = 0; i < links.size(); i++) {
      links.get(i).changeSortOrder(i);
    }
  }

  @Transactional
  public void delete(Long id, Long userId, String requestedTeam) {
    linkRepository.delete(getTeamLink(id, userId, requestedTeam));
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
    if (memberRepository == null || teamService == null || userId == null) return null;
    var member = memberRepository.findById(userId).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    return teamService.resolve(member, requestedTeam);
  }
}
