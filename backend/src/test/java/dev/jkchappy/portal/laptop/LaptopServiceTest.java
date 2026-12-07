package dev.jkchappy.portal.laptop;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;

// 마이그레이션으로 노트북 3대(갤럭시북·그램 1·그램 2)가 이 순서로 들어 있는 상태에서 시작
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, LaptopService.class, LaptopServiceTest.Config.class})
class LaptopServiceTest {

  // 한국 시각 2026-12-07 23:30 (UTC로는 같은 날 14:30)
  static final Instant NOW = Instant.parse("2026-12-07T14:30:00Z");

  @TestConfiguration
  static class Config {
    @Bean
    Clock clock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }
  }

  @Autowired
  private LaptopService service;

  @Autowired
  private MemberRepository memberRepository;

  private Long laptop(int index) {
    return service.laptops().get(index).id();
  }

  private Long member(String name, boolean admin) {
    Member member = Member.create(name);
    if (admin) member.grantAdmin();
    return memberRepository.saveAndFlush(member).getId();
  }

  private static LoanRequest request(Long laptopId, String from, String to) {
    return new LoanRequest(laptopId, Instant.parse(from), Instant.parse(to), " 기획 회의 ", "기획1팀", null, null);
  }

  @Test
  void laptops_seededInOrder_andAdminCanAddMoveRenameDelete() {
    assertThat(service.laptops()).extracting(LaptopItem::name)
      .containsExactly("갤럭시북 (15.6\", 블랙 가방)", "그램 1 (17\", 네이비 가방)", "그램 2 (17\", 아이보리 가방)");

    List<LaptopItem> added = service.createLaptop(new LaptopRequest(" 새 노트북 ", " "));
    assertThat(added.get(3).name()).isEqualTo("새 노트북");
    assertThat(added.get(3).memo()).isNull();
    assertThatThrownBy(() -> service.createLaptop(new LaptopRequest("새 노트북", null))).isInstanceOf(BusinessException.class);

    Long id = added.get(3).id();
    assertThat(service.moveLaptop(id, 0).get(0).id()).isEqualTo(id);
    assertThat(service.updateLaptop(id, new LaptopRequest("바뀐 노트북", "가방 번호")).get(0).memo()).isEqualTo("가방 번호");
    assertThat(service.deleteLaptop(id)).hasSize(3);
  }

  // 같은 노트북은 시간이 겹치면 막고, 맞닿기만 하거나 다른 노트북이면 됨
  @Test
  void createLoan_rejectsOverlapOnSameLaptop() {
    Long me = member("예약자", false);
    LoanItem loan = service.createLoan(request(laptop(0), "2026-12-08T01:00:00Z", "2026-12-08T03:00:00Z"), me);
    assertThat(loan.purpose()).isEqualTo("기획 회의");
    assertThat(loan.memberId()).isEqualTo(me);
    assertThat(loan.memberName()).isEqualTo("예약자");

    assertThatThrownBy(() -> service.createLoan(request(laptop(0), "2026-12-08T02:00:00Z", "2026-12-08T04:00:00Z"), me))
      .isInstanceOf(BusinessException.class).hasMessageContaining("기존 예약과 사용 시간이 중복됩니다.");
    service.createLoan(request(laptop(0), "2026-12-08T03:00:00Z", "2026-12-08T04:00:00Z"), me);
    service.createLoan(request(laptop(1), "2026-12-08T02:00:00Z", "2026-12-08T04:00:00Z"), me);
    assertThatThrownBy(() -> service.createLoan(request(laptop(2), "2026-12-08T04:00:00Z", "2026-12-08T04:00:00Z"), me))
      .isInstanceOf(BusinessException.class);

    // 자기 자신과는 겹침으로 보지 않음
    service.updateLoan(loan.id(), request(laptop(0), "2026-12-08T00:30:00Z", "2026-12-08T03:00:00Z"), me);
    assertThat(service.loans(Instant.parse("2026-12-01T00:00:00Z"), Instant.parse("2026-12-31T00:00:00Z"))).hasSize(3);
    // 대여 기록이 있는 노트북은 지우지 않음
    assertThatThrownBy(() -> service.deleteLaptop(laptop(0))).isInstanceOf(BusinessException.class);
  }

  // 고치고 지우는 건 등록한 사람·담당자·관리자, 반납은 누구나 (한국 날짜로 기록, 다시 누르면 취소)
  @Test
  void editPermissions_andReturnToggle() {
    Long owner = member("등록자", false);
    Long other = member("다른 사람", false);
    Long admin = member("관리자", true);
    LoanItem loan = service.createLoan(request(laptop(1), "2026-12-07T01:00:00Z", "2026-12-07T03:00:00Z"), owner);

    assertThatThrownBy(() -> service.deleteLoan(loan.id(), other)).isInstanceOf(BusinessException.class);
    service.updateLoan(loan.id(), request(laptop(1), "2026-12-07T01:00:00Z", "2026-12-07T05:00:00Z"), admin);

    assertThat(service.toggleReturned(loan.id()).returnedOn()).isEqualTo(LocalDate.of(2026, 12, 7));
    assertThat(service.toggleReturned(loan.id()).returnedOn()).isNull();

    service.deleteLoan(loan.id(), owner);
    assertThat(service.loans(Instant.parse("2026-12-01T00:00:00Z"), Instant.parse("2026-12-31T00:00:00Z"))).isEmpty();
  }
}
