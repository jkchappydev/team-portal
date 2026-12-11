package dev.jkchappy.portal.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.audit.dto.AccessLogItem;
import dev.jkchappy.portal.audit.dto.AccessLogPage;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.link.SidebarLink;
import dev.jkchappy.portal.link.SidebarLinkRepository;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;

// 실제 DB에서 조건 검색과 이름·링크 제목 붙이기 확인
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, AccessLogQueryService.class, AccessLogQueryServiceTest.FixedClock.class})
class AccessLogQueryServiceTest {

  // 2026-12-11 10:00 (한국 시간)
  static final Instant NOW = Instant.parse("2026-12-11T01:00:00Z");

  @TestConfiguration
  static class FixedClock {
    @Bean
    Clock clock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }
  }

  @Autowired private AccessLogQueryService queries;
  @Autowired private AccessLogRepository repository;
  @Autowired private MemberRepository memberRepository;
  @Autowired private SidebarLinkRepository linkRepository;

  private Long memberId;
  private Long linkId;

  @BeforeEach
  void setUp() {
    repository.deleteAll();
    memberId = memberRepository.save(Member.create("테스트 팀원")).getId();
    linkId = linkRepository.save(SidebarLink.create("젠킨스", "https://ci.example.com", null, null, 0, memberId, "운영팀")).getId();
    save(AccessEvent.LOGIN_SUCCESS, memberId, "member@example.com", null, null, "203.0.113.25", NOW.minusSeconds(60));
    save(AccessEvent.LINK_ACCOUNT_VIEW, memberId, null, "link:" + linkId, null, "203.0.113.25", NOW.minusSeconds(30));
    save(AccessEvent.LINK_ACCOUNT_VIEW, memberId, null, "link:999", "거부: NOT_FOUND", "203.0.113.25", NOW.minusSeconds(20));
    save(AccessEvent.LOGIN_DENIED, null, "outsider@gmail.com", null, "회사 계정 아님", "198.51.100.77", NOW.minusSeconds(10));
    // 어제 기록 (오늘만 볼 때는 빠짐)
    save(AccessEvent.LOGIN_FAILURE, null, null, null, "invalid_state_parameter", "198.51.100.77", NOW.minus(Duration.ofHours(12)));
  }

  private void save(AccessEvent event, Long member, String email, String target, String detail, String ip, Instant at) {
    repository.save(AccessLog.create(event, member, email, target, detail, ip, ip, "Mozilla/5.0", at));
  }

  private AccessLogPage search(int days, AccessEvent event, boolean warningOnly, Long member, String keyword) {
    return queries.search(new AccessLogQueryService.Search(days, event, warningOnly, member, keyword, 0));
  }

  // 최신순, 팀원 이름·링크 제목을 붙이고 지워진 링크는 제목 없음
  @Test
  void search_newestFirstWithNames() {
    AccessLogPage page = search(7, null, false, null, null);

    assertThat(page.totalCount()).isEqualTo(5);
    assertThat(page.items()).extracting(AccessLogItem::event).containsExactly(AccessEvent.LOGIN_DENIED,
      AccessEvent.LINK_ACCOUNT_VIEW, AccessEvent.LINK_ACCOUNT_VIEW, AccessEvent.LOGIN_SUCCESS, AccessEvent.LOGIN_FAILURE);
    assertThat(page.items().get(1).targetLabel()).isNull();
    assertThat(page.items().get(2).targetLabel()).isEqualTo("젠킨스");
    assertThat(page.items().get(3).memberName()).isEqualTo("테스트 팀원");
  }

  // 오늘만 보면 어제(한국 시간 기준) 기록은 빠짐
  @Test
  void search_todayOnly() {
    assertThat(search(1, null, false, null, null).totalCount()).isEqualTo(4);
  }

  // 세션 차단·개인 계정 예외 로그인도 주의 기록
  @Test
  void search_warningOnly_includesSessionRejectAndPersonalLogin() {
    save(AccessEvent.SESSION_REJECTED, memberId, "member@example.com", null, "브라우저 정보 불일치", "198.51.100.9", NOW.minusSeconds(5));
    save(AccessEvent.LOGIN_SUCCESS, null, "dev@gmail.com", null, "개인 계정 예외 허용", "203.0.113.30", NOW.minusSeconds(3));

    assertThat(search(7, null, true, null, null).items()).extracting(AccessLogItem::detail)
      .containsExactly("개인 계정 예외 허용", "브라우저 정보 불일치", "회사 계정 아님", "거부: NOT_FOUND", "invalid_state_parameter");
  }

  // 주의 기록: 차단·실패·한도 초과·거부된 조회만
  @Test
  void search_warningOnly() {
    assertThat(search(7, null, true, null, null).items()).extracting(AccessLogItem::detail)
      .containsExactly("회사 계정 아님", "거부: NOT_FOUND", "invalid_state_parameter");
  }

  // 종류·팀원·이메일/IP 검색어로 거름
  @Test
  void search_byEventMemberAndKeyword() {
    assertThat(search(7, AccessEvent.LINK_ACCOUNT_VIEW, false, null, null).totalCount()).isEqualTo(2);
    assertThat(search(7, null, false, memberId, null).totalCount()).isEqualTo(3);
    assertThat(search(7, null, false, null, "GMAIL").items()).extracting(AccessLogItem::email).containsExactly("outsider@gmail.com");
    assertThat(search(7, null, false, null, "198.51.100").totalCount()).isEqualTo(2);
    assertThat(search(7, null, false, null, "%").totalCount()).isZero();
  }

  // 보관 기간을 넘는 기간은 거부
  @Test
  void search_invalidDays_throws() {
    assertThatThrownBy(() -> search(0, null, false, null, null))
      .isInstanceOf(BusinessException.class).extracting("errorCode").isEqualTo(ErrorCode.INVALID_INPUT);
    assertThatThrownBy(() -> search(400, null, false, null, null))
      .isInstanceOf(BusinessException.class).extracting("errorCode").isEqualTo(ErrorCode.INVALID_INPUT);
  }
}
