package dev.jkchappy.portal.weeklyreport;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportReminderResponse;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 주간보고 작성 요청 알림: 관리자가 미제출 팀원에게 하루에 한 번 보내고, 받은 사람은 알림 종에서 확인
@Service
@RequiredArgsConstructor
public class WeeklyReportReminderService {

  // 다른 알림과 같은 기준: 14일 넘은 알림은 숨기고 최대 30건
  static final Duration LOOKBACK = Duration.ofDays(14);
  static final int MAX_ITEMS = 30;

  private final JdbcTemplate jdbcTemplate;
  private final MemberRepository memberRepository;
  private final Clock clock;

  // 작성 요청 알림 보내기 (관리자만, 이번 주까지, 제출하지 않은 활성 팀원에게만, 본인에게는 개발자만 확인용으로)
  @Transactional
  public void send(Long senderId, Long recipientId, LocalDate weekStart) {
    Member sender = requireAdmin(senderId);
    if (weekStart == null || weekStart.getDayOfWeek() != DayOfWeek.MONDAY) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "주의 시작일(월요일)이 필요합니다.");
    }
    if (weekStart.isAfter(WeeklyReportService.currentReportWeek(clock))) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "아직 지나지 않은 주에는 알림을 보낼 수 없습니다.");
    }
    if (senderId.equals(recipientId) && !sender.isDeveloper()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "본인에게는 알림을 보낼 수 없습니다.");
    }
    memberRepository.findById(recipientId)
      .filter(m -> m.isActive() && !m.isDeleted())
      .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "팀원을 찾을 수 없습니다."));
    Integer submitted = jdbcTemplate.queryForObject("select count(*) from weekly_report "
      + "where member_id = ? and week_start = ? and status = 'SUBMITTED'", Integer.class, recipientId, weekStart);
    if (submitted != null && submitted > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이미 제출한 보고입니다.");
    }
    Instant now = clock.instant();
    LocalDate today = LocalDate.now(clock.withZone(WeeklyReportService.SEOUL));
    // 오늘 이미 보냈으면 아무것도 넣지 않음 (동시에 눌러도 한 건만)
    int inserted = jdbcTemplate.update("insert into weekly_report_reminder (recipient_id, sender_id, week_start, sent_on, created_at) "
        + "values (?, ?, ?, ?, ?) on conflict (recipient_id, week_start, sent_on) do nothing",
      recipientId, senderId, weekStart, today, Timestamp.from(now));
    if (inserted == 0) {
      throw new BusinessException(ErrorCode.WEEKLY_REMINDER_ALREADY_SENT);
    }
    // 같은 주에 전에 보낸 알림은 확인 처리해 종에는 최신 한 건만 남김
    jdbcTemplate.update("update weekly_report_reminder set read_at = ? where recipient_id = ? and week_start = ? "
      + "and sent_on <> ? and read_at is null", Timestamp.from(now), recipientId, weekStart, today);
  }

  // 아직 확인하지 않은 최근 작성 요청 알림, 최근순
  @Transactional(readOnly = true)
  public List<WeeklyReportReminderResponse> findUnread(Long memberId) {
    return jdbcTemplate.query("select r.id, r.week_start, r.created_at, m.name as sender_name "
        + "from weekly_report_reminder r join member m on m.id = r.sender_id "
        + "where r.recipient_id = ? and r.read_at is null and r.created_at > ? "
        + "order by r.created_at desc, r.id desc limit ?",
      (rs, i) -> new WeeklyReportReminderResponse(rs.getLong("id"), rs.getObject("week_start", LocalDate.class),
        rs.getString("sender_name"), rs.getTimestamp("created_at").toInstant()),
      memberId, Timestamp.from(clock.instant().minus(LOOKBACK)), MAX_ITEMS);
  }

  // 알림 하나 확인 (다른 사람 알림이면 NOT_FOUND)
  @Transactional
  public void markRead(Long memberId, Long reminderId) {
    int updated = jdbcTemplate.update("update weekly_report_reminder set read_at = coalesce(read_at, ?) "
      + "where id = ? and recipient_id = ?", Timestamp.from(clock.instant()), reminderId, memberId);
    if (updated == 0) {
      throw new BusinessException(ErrorCode.NOT_FOUND);
    }
  }

  @Transactional
  public void markAllRead(Long memberId) {
    jdbcTemplate.update("update weekly_report_reminder set read_at = ? where recipient_id = ? and read_at is null",
      Timestamp.from(clock.instant()), memberId);
  }

  private Member requireAdmin(Long memberId) {
    return memberRepository.findById(memberId)
      .filter(m -> m.isActive() && !m.isDeleted() && m.isAdmin())
      .orElseThrow(() -> new BusinessException(ErrorCode.ADMIN_REQUIRED));
  }
}
