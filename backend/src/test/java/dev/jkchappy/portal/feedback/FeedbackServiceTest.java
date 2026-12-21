package dev.jkchappy.portal.feedback;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.attachment.FileStorage;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import java.io.IOException;
import java.nio.file.Files;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

// 실제 DB에서 버그 및 건의 게시판 등록·목록·수정·삭제·완료 표시 검증
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, FeedbackService.class, FeedbackServiceTest.Config.class})
class FeedbackServiceTest {

  static final Instant NOW = Instant.parse("2026-12-21T01:00:00Z");

  @TestConfiguration
  static class Config {
    @Bean
    Clock clock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }

    // 시험용 임시 폴더 저장소
    @Bean
    FileStorage fileStorage() throws IOException {
      return new FileStorage(Files.createTempDirectory("feedback-test").toString());
    }
  }

  @Autowired
  private FeedbackService service;

  @Autowired
  private MemberRepository memberRepository;

  private Long member(String name, boolean admin) {
    Member member = Member.create(name);
    if (admin) member.grantAdmin();
    return memberRepository.saveAndFlush(member).getId();
  }

  @Test
  void create_trimsAndShowsWriter() {
    Long writer = member("작성자", false);

    FeedbackItem item = service.create(new FeedbackRequest(" 버튼 오류 ", " 저장이 안 됩니다 "), List.of(), writer);

    assertThat(item.title()).isEqualTo("버튼 오류");
    assertThat(item.content()).isEqualTo("저장이 안 됩니다");
    assertThat(item.createdByName()).isEqualTo("작성자");
    assertThat(item.createdAt()).isEqualTo(NOW);
    assertThat(item.done()).isFalse();
  }

  // 같은 시각이면 나중에 등록한 글(번호가 큰 글)이 위
  @Test
  void list_newestFirst_pagedBySize() {
    Long writer = member("작성자", false);
    FeedbackItem first = null;
    for (int i = 0; i <= FeedbackService.PAGE_SIZE; i++) {
      FeedbackItem item = service.create(new FeedbackRequest("글" + i, "내용"), List.of(), writer);
      if (first == null) first = item;
    }

    FeedbackPage page = service.list(0);

    assertThat(page.total()).isEqualTo(FeedbackService.PAGE_SIZE + 1);
    assertThat(page.items()).hasSize(FeedbackService.PAGE_SIZE);
    assertThat(page.items().get(0).title()).isEqualTo("글" + FeedbackService.PAGE_SIZE);
    assertThat(service.list(1).items()).extracting(FeedbackItem::id).containsExactly(first.id());
  }

  // 수정·삭제는 작성자 본인만 (관리자도 남의 글은 불가)
  @Test
  void updateAndDelete_onlyWriter() {
    Long writer = member("작성자", false);
    Long admin = member("관리자", true);
    FeedbackItem item = service.create(new FeedbackRequest("제목", "내용"), List.of(), writer);

    assertThatThrownBy(() -> service.update(item.id(), new FeedbackRequest("바꿈", "바꿈"), List.of(), List.of(), admin))
      .isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> service.delete(item.id(), admin)).isInstanceOf(BusinessException.class);

    assertThat(service.update(item.id(), new FeedbackRequest("바꾼 제목", "바꾼 내용"), List.of(), List.of(), writer).title()).isEqualTo("바꾼 제목");
    service.delete(item.id(), writer);
    assertThat(service.list(0).total()).isZero();
  }

  @Test
  void markDone_canBeUndone() {
    Long writer = member("작성자", false);
    Long admin = member("관리자", true);
    FeedbackItem item = service.create(new FeedbackRequest("제목", "내용"), List.of(), writer);

    FeedbackItem done = service.markDone(item.id(), true, admin);
    assertThat(done.doneAt()).isEqualTo(NOW);
    assertThat(done.doneByName()).isEqualTo("관리자");
    assertThat(service.markDone(item.id(), false, admin).done()).isFalse();
  }

  private static MultipartFile png(String name) {
    return new MockMultipartFile("images", name, "image/png", new byte[] {1, 2, 3});
  }

  // 이미지는 순서대로 붙고, 수정할 때 남길 이미지만 두고 새 이미지를 뒤에 붙임
  @Test
  void images_createAndKeepOnUpdate() {
    Long writer = member("작성자", false);
    FeedbackItem item = service.create(new FeedbackRequest("제목", "내용"), List.of(png("a.png"), png("b.png")), writer);
    assertThat(item.images()).extracting(FeedbackImage::name).containsExactly("a.png", "b.png");
    assertThat(service.loadImage(item.images().get(0).id()).contentType()).isEqualTo("image/png");

    FeedbackItem updated = service.update(item.id(), new FeedbackRequest("제목", "내용"),
      List.of(item.images().get(1).id()), List.of(png("c.png")), writer);

    assertThat(updated.images()).extracting(FeedbackImage::name).containsExactly("b.png", "c.png");
    assertThat(service.list(0).items().get(0).images()).hasSize(2);
    assertThatThrownBy(() -> service.loadImage(item.images().get(0).id())).isInstanceOf(BusinessException.class);
  }

  // 이미지 형식과 장 수(기존 포함 10장) 제한
  @Test
  void images_rejectWrongTypeAndTooMany() {
    Long writer = member("작성자", false);
    MultipartFile svg = new MockMultipartFile("images", "x.svg", "image/svg+xml", new byte[] {1});
    assertThatThrownBy(() -> service.create(new FeedbackRequest("제목", "내용"), List.of(svg), writer))
      .isInstanceOf(BusinessException.class);

    List<MultipartFile> ten = java.util.stream.IntStream.range(0, FeedbackService.MAX_IMAGES).mapToObj(i -> png(i + ".png")).toList();
    FeedbackItem item = service.create(new FeedbackRequest("제목", "내용"), ten, writer);
    List<Long> keep = item.images().stream().map(FeedbackImage::id).toList();
    assertThatThrownBy(() -> service.update(item.id(), new FeedbackRequest("제목", "내용"), keep, List.of(png("more.png")), writer))
      .isInstanceOf(BusinessException.class);
  }
}
