package dev.jkchappy.portal.seatchart;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.attachment.FileStorage;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, SeatChartService.class, SeatChartServiceTest.Config.class})
class SeatChartServiceTest {

  static final Instant NOW = Instant.parse("2026-12-07T01:00:00Z");

  @TempDir
  static Path storageDir;

  @TestConfiguration
  static class Config {
    @Bean
    Clock clock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }

    @Bean
    FileStorage fileStorage() {
      return new FileStorage(storageDir.toString());
    }
  }

  @Autowired
  private SeatChartService service;

  @Autowired
  private MemberRepository memberRepository;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  private static MockMultipartFile image(String type, byte[] bytes) {
    return new MockMultipartFile("file", "seat.png", type, bytes);
  }

  @Test
  void replace_storesOneImage_andReplacingKeepsOnlyTheLatest() {
    Long admin = memberRepository.save(Member.create("관리자")).getId();
    assertThat(service.find().exists()).isFalse();

    SeatChartInfo first = service.replace(admin, image("image/png", new byte[] {1, 2, 3}));
    assertThat(first.exists()).isTrue();
    assertThat(first.updatedByName()).isEqualTo("관리자");
    assertThat(first.version()).isEqualTo(NOW.toEpochMilli());
    assertThat(service.loadImage().contentType()).isEqualTo("image/png");

    service.replace(admin, image("image/jpeg", new byte[] {4, 5}));
    // 부서에 하나만: 새로 올리면 행이 바뀌고 늘어나지 않음
    assertThat(jdbcTemplate.queryForObject("select count(*) from seat_chart", Integer.class)).isEqualTo(1);
    assertThat(service.loadImage().contentType()).isEqualTo("image/jpeg");
  }

  @Test
  void replace_rejectsEmptyOrNonImageFiles() {
    Long admin = memberRepository.save(Member.create("관리자")).getId();
    assertThatThrownBy(() -> service.replace(admin, image("image/png", new byte[0]))).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.replace(admin, image("application/pdf", new byte[] {1}))).isInstanceOf(BusinessException.class)
      .hasMessage("PNG, JPG, GIF, WEBP 이미지만 올릴 수 있습니다.");
    assertThat(service.find().exists()).isFalse();
  }

  @Test
  void remove_deletesTheChart() {
    Long admin = memberRepository.save(Member.create("관리자")).getId();
    service.replace(admin, image("image/png", new byte[] {1}));

    service.remove();

    assertThat(service.find().exists()).isFalse();
    assertThatThrownBy(service::loadImage).isInstanceOf(BusinessException.class);
  }
}
