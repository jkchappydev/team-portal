package dev.jkchappy.portal.workstatus;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class WorkStatusNoticeRepositoryTest {

  private static final Instant NOW = Instant.parse("2026-11-13T01:00:00Z");

  @Autowired
  private WorkStatusNoticeRepository noticeRepository;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private EntityManager entityManager;

  // 등록 시각은 저장할 때 지금으로 채워지므로 저장한 뒤 SQL로 맞춤
  private Long member(String name, Instant joinedAt) {
    Long id = memberRepository.saveAndFlush(Member.create(name)).getId();
    entityManager.createNativeQuery("update member set created_at = :at where id = :id")
      .setParameter("at", joinedAt).setParameter("id", id).executeUpdate();
    return id;
  }

  private Long member(String name) {
    return member(name, NOW.minusSeconds(100 * 86_400));
  }

  private Long notice(Long actorId, Instant at) {
    return noticeRepository.saveAndFlush(WorkStatusNotice.of(new WorkStatusChangedEvent(WorkStatusAction.CREATED,
      actorId, "홍길동 연차", LocalDate.of(2026, 11, 20), LocalDate.of(2026, 11, 20)), at)).getId();
  }

  private List<Long> unread(Long memberId) {
    return noticeRepository.findUnread(memberId, NOW.minus(WorkStatusNoticeService.LOOKBACK), 30).stream()
      .map(WorkStatusNotice::getId).toList();
  }

  private long rows(String table) {
    return ((Number) entityManager.createNativeQuery("select count(*) from " + table).getSingleResult()).longValue();
  }

  // 한 행을 바꾼 본인을 뺀 모두가 최근순으로 함께 보고, 14일이 지난 것은 나오지 않음
  @Test
  void findUnread_oneRowSharedByEveryoneExceptActor() {
    Long actor = member("바꾼사람");
    Long first = member("팀원1");
    Long second = member("팀원2");
    Long older = notice(actor, NOW.minusSeconds(60));
    Long newer = notice(actor, NOW);
    notice(actor, NOW.minusSeconds(20 * 86_400));

    assertThat(rows("work_status_notice")).isEqualTo(3);
    assertThat(unread(first)).containsExactly(newer, older);
    assertThat(unread(second)).containsExactly(newer, older);
    assertThat(unread(actor)).isEmpty();
    assertThat(noticeRepository.findUnread(first, NOW.minusSeconds(86_400), 1)).extracting(WorkStatusNotice::getId)
      .containsExactly(newer);
  }

  // 새로 들어온 팀원에게는 들어오기 전 알림이 보이지 않음
  @Test
  void findUnread_newMember_seesOnlyNoticesAfterJoining() {
    Long actor = member("바꾼사람");
    Long newcomer = member("새 팀원", NOW.minusSeconds(30));
    notice(actor, NOW.minusSeconds(60));
    Long after = notice(actor, NOW);

    assertThat(unread(newcomer)).containsExactly(after);
  }

  @Test
  void markRead_hidesOnlyThatNoticeForOnlyMe() {
    Long actor = member("바꾼사람");
    Long me = member("나");
    Long other = member("동료");
    Long older = notice(actor, NOW.minusSeconds(60));
    Long newer = notice(actor, NOW);

    noticeRepository.markRead(me, newer);
    noticeRepository.markRead(me, newer);

    assertThat(unread(me)).containsExactly(older);
    assertThat(unread(other)).containsExactly(newer, older);
  }

  // 모두 확인은 사람마다 한 행만 남기고, 하나씩 확인한 기록은 정리하며, 이후 알림은 다시 보임
  @Test
  void markAllRead_keepsOneRowPerMember_andShowsLaterNotices() {
    Long actor = member("바꾼사람");
    Long me = member("나");
    Long other = member("동료");
    noticeRepository.markAllRead(me);
    assertThat(rows("work_status_notice_read_until")).isZero();

    Long first = notice(actor, NOW.minusSeconds(120));
    Long second = notice(actor, NOW.minusSeconds(60));
    noticeRepository.markRead(me, first);
    noticeRepository.markRead(other, first);
    noticeRepository.markAllRead(me);
    noticeRepository.deleteReadsBeforeReadUntil(me);

    assertThat(unread(me)).isEmpty();
    assertThat(unread(other)).containsExactly(second);
    // 동료의 기록만 남음
    assertThat(rows("work_status_notice_read")).isEqualTo(1);

    Long later = notice(actor, NOW);
    assertThat(unread(me)).containsExactly(later);
    noticeRepository.markAllRead(me);
    assertThat(unread(me)).isEmpty();
    assertThat(rows("work_status_notice_read_until")).isEqualTo(1);
  }
}
