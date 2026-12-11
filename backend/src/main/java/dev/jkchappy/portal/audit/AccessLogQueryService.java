package dev.jkchappy.portal.audit;

import dev.jkchappy.portal.audit.dto.AccessLogItem;
import dev.jkchappy.portal.audit.dto.AccessLogPage;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.link.SidebarLink;
import dev.jkchappy.portal.link.SidebarLinkRepository;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 관리자 접근 기록 조회 (기간·종류·팀원·이메일/IP로 거르고 최신순 50건씩)
@Service
@RequiredArgsConstructor
public class AccessLogQueryService {

  static final int PAGE_SIZE = 50;
  static final ZoneId PORTAL_ZONE = ZoneId.of("Asia/Seoul");
  static final String LINK_TARGET_PREFIX = "link:";

  private final AccessLogRepository repository;
  private final MemberRepository memberRepository;
  private final SidebarLinkRepository linkRepository;
  private final Clock clock;

  // 거를 조건 (days: 오늘 포함 최근 며칠, warningOnly: 차단·실패·한도 초과·거부된 조회·세션 차단·개인 계정 로그인만)
  public record Search(int days, AccessEvent event, boolean warningOnly, Long memberId, String keyword, int page) {}

  @Transactional(readOnly = true)
  public AccessLogPage search(Search search) {
    if (search.days() < 1 || search.days() > AccessLogService.RETENTION.toDays() || search.page() < 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT);
    }
    Instant from = LocalDate.now(clock.withZone(PORTAL_ZONE)).minusDays(search.days() - 1L)
      .atStartOfDay(PORTAL_ZONE).toInstant();
    Page<AccessLog> page = repository.findAll(matching(search, from),
      PageRequest.of(search.page(), PAGE_SIZE, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"))));
    return new AccessLogPage(toItems(page.getContent()), search.page(), page.getTotalPages(), page.getTotalElements());
  }

  private static Specification<AccessLog> matching(Search search, Instant from) {
    return (root, query, cb) -> {
      List<Predicate> conditions = new ArrayList<>();
      conditions.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from));
      if (search.event() != null) conditions.add(cb.equal(root.get("event"), search.event()));
      if (search.warningOnly()) {
        conditions.add(cb.or(
          root.get("event").in(AccessEvent.LOGIN_DENIED, AccessEvent.LOGIN_FAILURE, AccessEvent.LINK_ACCOUNT_LIMITED,
            AccessEvent.SESSION_REJECTED),
          cb.and(cb.equal(root.get("event"), AccessEvent.LINK_ACCOUNT_VIEW), cb.like(root.get("detail"), "거부%")),
          cb.and(cb.equal(root.get("event"), AccessEvent.LOGIN_SUCCESS), cb.like(root.get("detail"), "개인 계정%"))));
      }
      if (search.memberId() != null) conditions.add(cb.equal(root.get("memberId"), search.memberId()));
      if (search.keyword() != null && !search.keyword().isBlank()) {
        String pattern = "%" + escapeLike(search.keyword().trim().toLowerCase()) + "%";
        conditions.add(cb.or(
          cb.like(cb.lower(root.get("email")), pattern, '\\'),
          cb.like(root.get("ip"), pattern, '\\'),
          cb.like(root.get("forwardedFor"), pattern, '\\')));
      }
      return cb.and(conditions.toArray(Predicate[]::new));
    };
  }

  // 검색어의 %·_를 글자 그대로 찾도록
  static String escapeLike(String value) {
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
  }

  // 한 쪽에 나온 팀원·링크를 한 번씩만 묶어 조회해 이름·제목을 붙임
  private List<AccessLogItem> toItems(List<AccessLog> logs) {
    List<Long> memberIds = logs.stream().map(AccessLog::getMemberId).filter(Objects::nonNull).distinct().toList();
    Map<Long, String> memberNames = memberRepository.findAllById(memberIds).stream()
      .collect(Collectors.toMap(Member::getId, Member::getName));
    List<Long> linkIds = logs.stream().map(log -> linkId(log.getTarget())).filter(Objects::nonNull).distinct().toList();
    Map<Long, String> linkTitles = linkRepository.findAllById(linkIds).stream()
      .collect(Collectors.toMap(SidebarLink::getId, SidebarLink::getTitle));
    Function<AccessLog, String> targetLabel = log -> {
      Long linkId = linkId(log.getTarget());
      return linkId == null ? null : linkTitles.get(linkId);
    };
    return logs.stream().map(log -> new AccessLogItem(log.getId(), log.getEvent(), log.getMemberId(),
      memberNames.get(log.getMemberId()), log.getEmail(), log.getTarget(), targetLabel.apply(log), log.getDetail(),
      log.getIp(), log.getForwardedFor(), log.getUserAgent(), log.getCreatedAt())).toList();
  }

  private static Long linkId(String target) {
    if (target == null || !target.startsWith(LINK_TARGET_PREFIX)) return null;
    try {
      return Long.parseLong(target.substring(LINK_TARGET_PREFIX.length()));
    } catch (NumberFormatException e) {
      return null;
    }
  }
}
