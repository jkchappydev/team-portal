package dev.jkchappy.portal.workstatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.workstatus.dto.WorkStatusNoticeList;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class WorkStatusNoticeServiceTest {

  private static final Instant NOW = Instant.parse("2026-11-13T01:00:00Z");

  private static final WorkStatusChangedEvent EVENT = new WorkStatusChangedEvent(WorkStatusAction.CREATED, 2L,
    "홍길동 연차", LocalDate.of(2026, 11, 20), LocalDate.of(2026, 11, 20));

  @Mock
  private WorkStatusNoticeRepository noticeRepository;

  @Mock
  private MemberService memberService;

  private WorkStatusNoticeService service() {
    return new WorkStatusNoticeService(noticeRepository, memberService,
      Clock.fixed(NOW, ZoneOffset.UTC));
  }

  @Test
  void onChanged_savesOneNoticePerChange() {
    service().onChanged(EVENT);

    ArgumentCaptor<WorkStatusNotice> saved = ArgumentCaptor.forClass(WorkStatusNotice.class);
    verify(noticeRepository, times(1)).save(saved.capture());
    assertThat(saved.getValue().getActorId()).isEqualTo(2L);
    assertThat(saved.getValue().getAction()).isEqualTo(WorkStatusAction.CREATED);
    assertThat(saved.getValue().getLabel()).isEqualTo("홍길동 연차");
    assertThat(saved.getValue().getCreatedAt()).isEqualTo(NOW);
  }

  @Test
  void findUnread_returnsItemsWithActorName() {
    when(noticeRepository.findUnread(5L, NOW.minus(WorkStatusNoticeService.LOOKBACK),
      WorkStatusNoticeService.MAX_ITEMS)).thenReturn(List.of(WorkStatusNotice.of(EVENT, NOW)));
    when(memberService.findNamesByIds(anyList())).thenReturn(Map.of(2L, "김팀원"));

    WorkStatusNoticeList result = service().findUnread(5L);

    assertThat(result.items()).singleElement().satisfies(item -> {
      assertThat(item.actorName()).isEqualTo("김팀원");
      assertThat(item.action()).isEqualTo(WorkStatusAction.CREATED);
    });
  }

  @Test
  void markRead_missingOrOwnNotice_throwsNotFound() {
    when(noticeRepository.findById(9L)).thenReturn(Optional.empty());
    when(noticeRepository.findById(10L)).thenReturn(Optional.of(WorkStatusNotice.of(EVENT, NOW)));

    // 없는 알림(9), 본인(2)이 바꾼 알림(10)
    assertThatThrownBy(() -> service().markRead(1L, 9L)).isInstanceOfSatisfying(BusinessException.class,
      e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    assertThatThrownBy(() -> service().markRead(2L, 10L)).isInstanceOfSatisfying(BusinessException.class,
      e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    verify(noticeRepository, never()).markRead(any(), any());

    service().markRead(1L, 10L);
    verify(noticeRepository).markRead(1L, 10L);
  }
}
