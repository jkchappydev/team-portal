package dev.jkchappy.portal.workstatus;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.time.LocalDate;
import java.time.YearMonth;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class WorkStatusRepositoryTest {

  @Autowired
  private WorkStatusRepository workStatusRepository;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  private int count(String ym) {
    YearMonth month = YearMonth.parse(ym);
    return workStatusRepository.findOverlapping(month.atDay(1), month.atEndOfMonth()).size();
  }

  @Test
  void findByMonth_includesEntriesOverlappingMonthBoundary() {
    Member member = memberRepository.save(Member.create("홍길동"));
    workStatusRepository.save(WorkStatus.create(member.getId(), WorkStatusType.LEAVE,
      LocalDate.of(2026, 10, 30), LocalDate.of(2026, 11, 3), null, null, null, null, null,
      member.getId()));

    assertThat(count("2026-10")).isEqualTo(1);
    assertThat(count("2026-11")).isEqualTo(1);
    assertThat(count("2026-12")).isEqualTo(0);
  }

  // 월 조회는 종료일 우선 인덱스를 쓰고, 지난 기록 전체를 훑던 시작일 우선 인덱스는 없어야 함
  @Test
  void periodIndex_isEndDateFirst() {
    assertThat(jdbcTemplate.queryForList(
      "select indexdef from pg_indexes where tablename = 'work_status' and indexname = 'idx_work_status_end_start'",
      String.class)).singleElement().asString().contains("(end_date, start_date)");
    assertThat(jdbcTemplate.queryForObject(
      "select count(*) from pg_indexes where tablename = 'work_status' and indexname = 'idx_work_status_period'",
      Integer.class)).isZero();
  }

  @Test
  void findLeaveOverlapping_excludesNonLeaveTypesAndOtherMembers() {
    Member member = memberRepository.save(Member.create("홍길동"));
    Member other = memberRepository.save(Member.create("다른 팀원"));
    save(other.getId(), WorkStatusType.LEAVE, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), null);
    workStatusRepository.save(WorkStatus.create(member.getId(), WorkStatusType.LEAVE,
      LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2), null, null, null, null, null,
      member.getId()));
    workStatusRepository.save(WorkStatus.create(member.getId(), WorkStatusType.BUSINESS_TRIP,
      LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 3), null, null, null, "서울", null,
      member.getId()));

    assertThat(workStatusRepository.findLeaveOverlapping(java.util.List.of(member.getId()), LocalDate.of(2026, 1, 1),
      LocalDate.of(2026, 12, 31))).singleElement().satisfies(found -> {
        assertThat(found.getMemberId()).isEqualTo(member.getId());
        assertThat(found.getType()).isEqualTo(WorkStatusType.LEAVE);
      });
  }

  private WorkStatus save(Long memberId, WorkStatusType type, LocalDate from, LocalDate to, HalfDayPeriod period) {
    return workStatusRepository.save(WorkStatus.create(memberId, type, from, to, period, null, null, null, null, memberId));
  }

  @Test
  void findMemberOverlapping_onlyThatMembersEntriesOverlappingPeriod() {
    Long me = memberRepository.save(Member.create("홍길동")).getId();
    Long other = memberRepository.save(Member.create("이순신")).getId();
    WorkStatus leave = save(me, WorkStatusType.LEAVE, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 4), null);
    WorkStatus half = save(me, WorkStatusType.HALF_DAY, LocalDate.of(2026, 11, 5), LocalDate.of(2026, 11, 5), HalfDayPeriod.AM);
    save(me, WorkStatusType.OTHER, LocalDate.of(2026, 11, 6), LocalDate.of(2026, 11, 6), null);
    save(other, WorkStatusType.LEAVE, LocalDate.of(2026, 11, 4), LocalDate.of(2026, 11, 4), null);

    assertThat(workStatusRepository.findMemberOverlapping(me, LocalDate.of(2026, 11, 4), LocalDate.of(2026, 11, 5)))
      .extracting(WorkStatus::getId).containsExactly(leave.getId(), half.getId());
  }
}
