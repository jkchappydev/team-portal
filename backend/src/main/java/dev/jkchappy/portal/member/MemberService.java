package dev.jkchappy.portal.member;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.account.Account;
import dev.jkchappy.portal.account.AccountRepository;
import dev.jkchappy.portal.member.dto.MemberCreateRequest;
import dev.jkchappy.portal.member.dto.MemberResponse;
import dev.jkchappy.portal.member.dto.MemberUpdateRequest;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MemberService {

  private final MemberRepository memberRepository;
  private final TeamService teamService;
  private final AccountRepository accountRepository;
  private final Clock clock;

  // 삭제일은 회사 기준 날짜로 기록
  static final ZoneId PORTAL_ZONE = ZoneId.of("Asia/Seoul");

  // 이름순 조회 (기본은 활성 팀원만, 삭제한 팀원은 항상 제외)
  @Transactional(readOnly = true)
  public List<MemberResponse> findAll(boolean includeInactive) {
    List<Member> members = MemberOrder.sorted(includeInactive
      ? memberRepository.findByDeletedOnIsNullOrderByNameAsc()
      : memberRepository.findByActiveTrueOrderByNameAsc());
    Map<Long, String> emails = new HashMap<>();
    if (!members.isEmpty()) {
      accountRepository.findByMemberIdIn(members.stream().map(Member::getId).toList())
        .forEach(account -> emails.put(account.getMember().getId(), account.getEmail()));
    }
    return members.stream().map(member -> MemberResponse.from(member, emails.get(member.getId()))).toList();
  }

  @Transactional
  public MemberResponse create(MemberCreateRequest request) {
    String name = normalizeName(request.name());
    Member member = Member.create(name);
    MemberOrder.placeNew(member, memberRepository.lockAllForOrder());
    return MemberResponse.from(memberRepository.save(member));
  }

  @Transactional
  public MemberResponse update(Long id, MemberUpdateRequest request) {
    Member member = memberRepository.findById(id)
      .filter(m -> !m.isDeleted())
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    if (request.name() != null) {
      member.rename(normalizeName(request.name()));
    }
    if (request.department() != null || request.jobRank() != null) {
      member.setOrganization(request.department() == null ? member.getDepartment() : normalizeDepartment(request.department()),
        request.jobRank() == null ? member.getJobRank() : request.jobRank());
    }
    if (request.team() != null) {
      // 빈 값은 팀 없이 부서에 바로 속함 (예: 상무)
      member.changeTeam(request.team().isBlank() ? null : normalizeTeam(request.team()));
    }
    if (request.team() != null || request.subTeam() != null) {
      member.changeSubTeam(resolveSubTeam(member, request.subTeam()));
    }
    if (request.phone() != null) {
      member.changePhone(normalizePhone(request.phone()));
    }
    if (request.extension() != null) {
      member.changeExtension(normalizeExtension(request.extension()));
    }
    // 삭제 대신 비활성화로 과거 작성 이력 보존
    if (request.active() != null) {
      if (request.active()) {
        member.activate();
      } else {
        if (member.isActive() && member.isAdmin() && memberRepository.lockActiveAdmins().size() <= 1) {
          throw new BusinessException(ErrorCode.LAST_ADMIN);
        }
        if (member.isDeveloper()) {
          throw new BusinessException(ErrorCode.FORBIDDEN, "개발자 권한 팀원은 비활성화할 수 없습니다.");
        }
        member.deactivate();
      }
    }
    return MemberResponse.from(member, accountRepository.findByMemberId(id).map(Account::getEmail).orElse(null));
  }

  // 퇴사 등으로 팀원 목록에서 삭제 (행은 남겨 작성 문서·근무 상황·연차 기록과 이름 표시 유지, 로그인은 막힘)
  @Transactional
  public void delete(Long id, Long currentUserId) {
    if (id.equals(currentUserId)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "자기 자신은 삭제할 수 없습니다.");
    }
    List<Member> activeAdmins = memberRepository.lockActiveAdmins();
    Member member = memberRepository.findForUpdateById(id)
      .filter(m -> !m.isDeleted())
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    if (member.isAdmin() && member.isActive() && activeAdmins.size() <= 1) {
      throw new BusinessException(ErrorCode.LAST_ADMIN);
    }
    if (member.isDeveloper()) {
      throw new BusinessException(ErrorCode.FORBIDDEN, "개발자 권한 팀원은 삭제할 수 없습니다.");
    }
    member.markDeleted(LocalDate.now(clock.withZone(PORTAL_ZONE)));
  }

  // 공동 편집 접속 팀원의 활성 상태 확인
  @Transactional(readOnly = true)
  public Member getActiveMember(Long id) {
    return memberRepository.findById(id)
      .filter(Member::isActive)
      .orElseThrow(() -> new BusinessException(ErrorCode.MEMBER_INACTIVE));
  }

  // 작성자 이름 표시용: 비활성 팀원 포함
  @Transactional(readOnly = true)
  public Map<Long, String> findNamesByIds(Collection<Long> ids) {
    Map<Long, String> names = new HashMap<>();
    if (ids.isEmpty()) {
      return names;
    }
    memberRepository.findAllById(ids).forEach(m -> names.put(m.getId(), m.getName()));
    return names;
  }

  // 부서원 관리에서 다른 팀·소속 아래로 끌어 놓기: 팀·소속을 바꾸고 beforeId 앞으로 순서 이동 (팀이 null이면 팀 미지정)
  @Transactional
  public void place(Long memberId, String team, String subTeam, Long beforeId) {
    Member member = memberRepository.findById(memberId)
      .filter(m -> !m.isDeleted())
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    String teamValue = team == null || team.isBlank() ? null : team.trim();
    String subTeamValue = subTeam == null || subTeam.isBlank() ? null : subTeam.trim();
    if (teamValue != null && !teamService.exists(teamValue)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "등록된 팀만 선택할 수 있습니다.");
    }
    if (subTeamValue != null && !teamService.subTeamsOf(teamValue).contains(subTeamValue)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "고른 팀의 소속만 선택할 수 있습니다.");
    }
    member.changeTeam(teamValue);
    member.changeSubTeam(subTeamValue);
    move(memberId, beforeId);
  }

  // 화면에서 끌어서 순서 변경: 관리자·개발자는 모든 부서원, 그 외는 자기 팀 안에서만 (볼 수 있는 팀 범위와 같음)
  @Transactional
  public void moveBy(Long actorId, Long memberId, Long beforeId) {
    Member actor = getActiveMember(actorId);
    if (!actor.isAdmin() && !actor.isDeveloper()) {
      requireSameTeam(actor, memberId);
      if (beforeId != null) requireSameTeam(actor, beforeId);
    }
    move(memberId, beforeId);
  }

  private void requireSameTeam(Member actor, Long memberId) {
    Member member = memberRepository.findById(memberId).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    if (actor.getTeam() == null || !actor.getTeam().equals(member.getTeam())) {
      throw new BusinessException(ErrorCode.FORBIDDEN, "같은 팀의 팀원 순서만 변경할 수 있습니다.");
    }
  }

  @Transactional
  public void move(Long memberId, Long beforeId) {
    List<Member> members = new ArrayList<>(MemberOrder.sorted(memberRepository.lockAllForOrder()));
    Member moving = members.stream().filter(member -> member.getId().equals(memberId)).findFirst()
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    if (memberId.equals(beforeId)) return;
    members.remove(moving);
    int target = members.size();
    if (beforeId != null) {
      target = -1;
      for (int i = 0; i < members.size(); i++) {
        if (members.get(i).getId().equals(beforeId)) { target = i; break; }
      }
      if (target < 0) throw new BusinessException(ErrorCode.INVALID_INPUT);
    }
    members.add(target, moving);
    for (int i = 0; i < members.size(); i++) members.get(i).changeSortOrder((long) i);
  }

  public static String normalizeDepartment(String department) {
    String value = department == null ? "" : department.trim();
    if (value.isEmpty() || value.length() > 100) throw new BusinessException(ErrorCode.INVALID_INPUT, "부서는 1~100자로 적어 주세요.");
    return value;
  }

  // 팀은 화면에서 목록으로 고르고, 서버는 길이만 확인 (팀 목록이 바뀌어도 예전 값은 그대로 둠)
  static String normalizeTeam(String team) {
    String value = team.trim();
    if (value.isEmpty() || value.length() > 50) throw new BusinessException(ErrorCode.INVALID_INPUT, "팀은 1~50자로 적어 주세요.");
    return value;
  }

  // 하위 팀은 지금 팀의 하위 팀 목록에서만 고름 (빈 값은 없음)
  // 하위 팀을 보내지 않고 팀만 바꿨으면, 새 팀에 없는 예전 하위 팀은 비움
  private String resolveSubTeam(Member member, String requested) {
    List<String> allowed = teamService.subTeamsOf(member.getTeam());
    if (requested == null) {
      return member.getSubTeam() != null && allowed.contains(member.getSubTeam()) ? member.getSubTeam() : null;
    }
    String value = requested.trim();
    if (value.isEmpty()) return null;
    if (!allowed.contains(value)) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "고른 팀의 하위 팀만 선택할 수 있습니다.");
    }
    return value;
  }

  // 필수 값, 숫자·하이픈·괄호·+·공백만 허용
  static String normalizePhone(String phone) {
    String value = phone.trim();
    if (value.isEmpty()) throw new BusinessException(ErrorCode.INVALID_INPUT, "전화번호를 입력해 주세요.");
    if (!value.matches("[0-9+() -]{7,20}")) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "전화번호는 숫자와 하이픈(-)으로 7~20자 입력해 주세요.");
    }
    // 숫자와 하이픈만 쓴 국내 번호는 하이픈 위치를 맞춰 저장 (01012345678 → 010-1234-5678)
    String digits = value.replace("-", "").replace(" ", "");
    return digits.matches("[0-9]+") ? hyphenatePhone(digits) : value;
  }

  // 서울(02)·휴대폰·지역번호·대표번호(8자리) 자리 규칙, 규칙에 없는 길이는 숫자 그대로
  public static String hyphenatePhone(String digits) {
    int length = digits.length();
    if (digits.startsWith("02") && (length == 9 || length == 10)) {
      return "02-" + digits.substring(2, length - 4) + "-" + digits.substring(length - 4);
    }
    if (length == 10 || length == 11) {
      return digits.substring(0, 3) + "-" + digits.substring(3, length - 4) + "-" + digits.substring(length - 4);
    }
    if (length == 8 && !digits.startsWith("0")) {
      return digits.substring(0, 4) + "-" + digits.substring(4);
    }
    return digits;
  }

  // 필수 값, 숫자 3자리까지만 허용
  static String normalizeExtension(String extension) {
    String value = extension.trim();
    if (value.isEmpty()) throw new BusinessException(ErrorCode.INVALID_INPUT, "내선번호를 입력해 주세요.");
    if (!value.matches("[0-9]{1,3}")) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "내선번호는 숫자 3자리까지 입력해 주세요.");
    }
    return value;
  }

  private String normalizeName(String name) {
    String trimmed = name == null ? "" : name.trim();
    if (trimmed.isEmpty() || trimmed.length() > 50) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이름은 1~50자로 적어 주세요.");
    }
    return trimmed;
  }
}
