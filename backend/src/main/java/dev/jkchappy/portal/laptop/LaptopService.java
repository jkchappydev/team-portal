package dev.jkchappy.portal.laptop;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 부서 공용 노트북과 대여 기록: 누구나 예약·반납, 고치고 지우는 건 등록한 사람·담당자·관리자, 노트북 목록은 관리자만
@Service
@RequiredArgsConstructor
public class LaptopService {

  static final ZoneId PORTAL_ZONE = ZoneId.of("Asia/Seoul");
  // 한 번에 보여 줄 대여 기록 최대 수 (기간으로 나눠 보므로 넉넉하게)
  static final int MAX_LOANS = 500;

  private final JdbcTemplate jdbcTemplate;
  private final MemberRepository memberRepository;
  private final Clock clock;

  @Transactional(readOnly = true)
  public List<LaptopItem> laptops() {
    return jdbcTemplate.query("select id, name, memo from laptop order by sort_order, id",
      (rs, i) -> new LaptopItem(rs.getLong(1), rs.getString(2), rs.getString(3)));
  }

  // 새 노트북은 맨 아래
  @Transactional
  public List<LaptopItem> createLaptop(LaptopRequest request) {
    String name = request.name().trim();
    lockLaptops();
    requireUniqueName(name, null);
    jdbcTemplate.update("insert into laptop (name, memo, sort_order) values (?, ?, (select coalesce(max(sort_order), -1) + 1 from laptop))",
      name, blankToNull(request.memo()));
    return laptops();
  }

  @Transactional
  public List<LaptopItem> updateLaptop(Long id, LaptopRequest request) {
    String name = request.name().trim();
    lockLaptops();
    requireLaptop(id);
    requireUniqueName(name, id);
    jdbcTemplate.update("update laptop set name = ?, memo = ? where id = ?", name, blankToNull(request.memo()), id);
    return laptops();
  }

  // 대여 기록이 있는 노트북은 기록이 사라지지 않도록 지우지 않음
  @Transactional
  public List<LaptopItem> deleteLaptop(Long id) {
    lockLaptops();
    requireLaptop(id);
    Integer loans = jdbcTemplate.queryForObject("select count(*) from laptop_loan where laptop_id = ?", Integer.class, id);
    if (loans != null && loans > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "대여 기록 " + loans + "건이 남아 있어 삭제할 수 없습니다.");
    }
    jdbcTemplate.update("delete from laptop where id = ?", id);
    reorder(jdbcTemplate.queryForList("select id from laptop order by sort_order, id", Long.class));
    return laptops();
  }

  @Transactional
  public List<LaptopItem> moveLaptop(Long id, int index) {
    lockLaptops();
    requireLaptop(id);
    List<Long> ids = new ArrayList<>(jdbcTemplate.queryForList("select id from laptop order by sort_order, id", Long.class));
    ids.remove(id);
    ids.add(Math.min(index, ids.size()), id);
    reorder(ids);
    return laptops();
  }

  // 기간과 겹치는 대여 (사용 시작 최신순, 최대 MAX_LOANS건)
  @Transactional(readOnly = true)
  public List<LoanItem> loans(Instant from, Instant to) {
    return jdbcTemplate.query("select l.id, l.laptop_id, d.name, l.starts_at, l.ends_at, l.purpose, l.organization, l.member_id, m.name, m.job_rank, "
        + "l.returned_on, l.note, l.created_by, l.created_at from laptop_loan l join laptop d on d.id = l.laptop_id "
        + "left join member m on m.id = l.member_id where l.starts_at < ? and l.ends_at > ? order by l.starts_at desc, l.id desc limit ?",
      (rs, i) -> new LoanItem(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getTimestamp(4).toInstant(), rs.getTimestamp(5).toInstant(),
        rs.getString(6), rs.getString(7), (Long) rs.getObject(8), rs.getString(9), rs.getString(10),
        rs.getDate(11) == null ? null : rs.getDate(11).toLocalDate(), rs.getString(12), (Long) rs.getObject(13), rs.getTimestamp(14).toInstant()),
      Timestamp.from(to), Timestamp.from(from), MAX_LOANS);
  }

  @Transactional
  public LoanItem createLoan(LoanRequest request, Long userId) {
    validate(request, null);
    Long memberId = request.memberId() == null ? userId : request.memberId();
    Long id = jdbcTemplate.queryForObject("insert into laptop_loan (laptop_id, starts_at, ends_at, purpose, organization, member_id, note, "
        + "created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?) returning id", Long.class,
      request.laptopId(), Timestamp.from(request.startsAt()), Timestamp.from(request.endsAt()), request.purpose().trim(),
      blankToNull(request.organization()), memberId, blankToNull(request.note()), userId, Timestamp.from(clock.instant()));
    return loan(id);
  }

  @Transactional
  public LoanItem updateLoan(Long id, LoanRequest request, Long userId) {
    LoanItem current = requireEditable(id, userId);
    validate(request, id);
    Long memberId = request.memberId() == null ? current.memberId() : request.memberId();
    jdbcTemplate.update("update laptop_loan set laptop_id = ?, starts_at = ?, ends_at = ?, purpose = ?, organization = ?, member_id = ?, "
        + "note = ? where id = ?", request.laptopId(), Timestamp.from(request.startsAt()), Timestamp.from(request.endsAt()),
      request.purpose().trim(), blankToNull(request.organization()), memberId, blankToNull(request.note()), id);
    return loan(id);
  }

  @Transactional
  public void deleteLoan(Long id, Long userId) {
    requireEditable(id, userId);
    jdbcTemplate.update("delete from laptop_loan where id = ?", id);
  }

  // 반납: 누구나 오늘 날짜로 반납 처리하고, 다시 누르면 반납 취소
  @Transactional
  public LoanItem toggleReturned(Long id) {
    LoanItem current = loan(id);
    LocalDate today = LocalDate.now(clock.withZone(PORTAL_ZONE));
    jdbcTemplate.update("update laptop_loan set returned_on = ? where id = ?", current.returnedOn() == null ? today : null, id);
    return loan(id);
  }

  private void validate(LoanRequest request, Long excludeId) {
    requireLaptop(request.laptopId());
    if (!request.endsAt().isAfter(request.startsAt())) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "종료 일시는 시작 일시보다 뒤여야 합니다.");
    }
    if (request.memberId() != null && memberRepository.findById(request.memberId()).filter(m -> !m.isDeleted()).isEmpty()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "담당자를 찾을 수 없습니다.");
    }
    // 같은 노트북의 겹치는 예약을 동시에 넣지 못하게 노트북 행을 잠그고 확인
    jdbcTemplate.queryForList("select id from laptop where id = ? for update", Long.class, request.laptopId());
    Integer overlaps = jdbcTemplate.queryForObject("select count(*) from laptop_loan where laptop_id = ? and starts_at < ? and ends_at > ? "
        + "and id <> ?", Integer.class, request.laptopId(), Timestamp.from(request.endsAt()), Timestamp.from(request.startsAt()),
      excludeId == null ? -1L : excludeId);
    if (overlaps != null && overlaps > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "기존 예약과 사용 시간이 중복됩니다.\n다른 시간대를 선택해 주세요.");
    }
  }

  // 고치고 지우는 건 등록한 사람·담당자·관리자만
  private LoanItem requireEditable(Long id, Long userId) {
    LoanItem current = loan(id);
    boolean admin = memberRepository.findById(userId).map(Member::isAdmin).orElse(false);
    if (!admin && !userId.equals(current.createdBy()) && !userId.equals(current.memberId())) {
      throw new BusinessException(ErrorCode.FORBIDDEN, "등록한 사람이나 담당자만 고칠 수 있습니다.");
    }
    return current;
  }

  private LoanItem loan(Long id) {
    List<LoanItem> found = jdbcTemplate.query("select l.id, l.laptop_id, d.name, l.starts_at, l.ends_at, l.purpose, l.organization, l.member_id, "
        + "m.name, m.job_rank, l.returned_on, l.note, l.created_by, l.created_at from laptop_loan l join laptop d on d.id = l.laptop_id "
        + "left join member m on m.id = l.member_id where l.id = ?",
      (rs, i) -> new LoanItem(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getTimestamp(4).toInstant(), rs.getTimestamp(5).toInstant(),
        rs.getString(6), rs.getString(7), (Long) rs.getObject(8), rs.getString(9), rs.getString(10),
        rs.getDate(11) == null ? null : rs.getDate(11).toLocalDate(), rs.getString(12), (Long) rs.getObject(13), rs.getTimestamp(14).toInstant()),
      id);
    if (found.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND);
    return found.get(0);
  }

  private void requireLaptop(Long id) {
    Integer count = jdbcTemplate.queryForObject("select count(*) from laptop where id = ?", Integer.class, id);
    if (count == null || count == 0) throw new BusinessException(ErrorCode.NOT_FOUND, "노트북을 찾을 수 없습니다.");
  }

  private void requireUniqueName(String name, Long exceptId) {
    Integer count = jdbcTemplate.queryForObject("select count(*) from laptop where name = ? and id <> ?", Integer.class, name,
      exceptId == null ? -1L : exceptId);
    if (count != null && count > 0) throw new BusinessException(ErrorCode.INVALID_INPUT, "이미 있는 노트북 이름입니다.");
  }

  // 노트북 목록을 바꾸는 요청끼리 순서가 꼬이지 않게
  private void lockLaptops() {
    jdbcTemplate.execute("lock table laptop in share row exclusive mode");
  }

  private void reorder(List<Long> ids) {
    for (int i = 0; i < ids.size(); i++) jdbcTemplate.update("update laptop set sort_order = ? where id = ?", i, ids.get(i));
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
