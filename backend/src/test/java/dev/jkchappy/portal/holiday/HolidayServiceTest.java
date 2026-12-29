package dev.jkchappy.portal.holiday;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.jkchappy.portal.holiday.HolidayCacheService.SyncState;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class HolidayServiceTest {

  private static final YearMonth JUNE = YearMonth.of(2026, 6);
  private static final LocalDate START = LocalDate.of(2026, 6, 1);
  private static final LocalDate END = LocalDate.of(2026, 6, 30);
  private static final List<HolidayData> FETCHED = List.of(new HolidayData(LocalDate.of(2026, 6, 3), "전국동시지방선거"));

  @Mock
  private HolidayCacheService cacheService;

  @Mock
  private HolidayProvider holidayProvider;

  @Mock
  private Clock clock;

  // 바로 실행하지 않고 모아 두는 실행기 (뒤에서 갱신하는지 확인용)
  private final List<Runnable> queued = new ArrayList<>();

  private HolidayService service(Executor executor) {
    lenient().when(clock.instant()).thenReturn(Instant.EPOCH);
    lenient().when(cacheService.findBetween(START, END)).thenReturn(List.of(
      Holiday.create(LocalDate.of(2026, 6, 3), "저장된 선거일", Instant.EPOCH)));
    return new HolidayService(cacheService, holidayProvider, clock, executor, Duration.ofMillis(50));
  }

  private void syncState(List<YearMonth> missing, List<YearMonth> stale) {
    when(holidayProvider.isEnabled()).thenReturn(true);
    when(cacheService.findSyncState(any())).thenReturn(new SyncState(missing, stale));
  }

  @Test
  void disabledProvider_returnsCachedDataWithoutSync() {
    assertThat(service(Runnable::run).findByMonth(JUNE)).extracting("name").containsExactly("저장된 선거일");
    verify(holidayProvider, never()).fetch(any());
  }

  @Test
  void missingMonth_isFetchedBeforeReading() {
    syncState(List.of(JUNE), List.of());
    when(holidayProvider.fetch(JUNE)).thenReturn(FETCHED);

    service(Runnable::run).findByMonth(JUNE);

    var order = org.mockito.Mockito.inOrder(cacheService);
    order.verify(cacheService).replace(JUNE, FETCHED);
    order.verify(cacheService).findBetween(START, END);
  }

  @Test
  void staleMonth_returnsCacheAndRefreshesInBackground() {
    syncState(List.of(), List.of(JUNE));
    HolidayService service = service(queued::add);

    assertThat(service.findByMonth(JUNE)).extracting("name").containsExactly("저장된 선거일");
    verify(holidayProvider, never()).fetch(any());

    // 갱신이 끝나기 전에 또 조회해도 같은 달을 두 번 받지 않음
    service.findByMonth(JUNE);
    assertThat(queued).hasSize(1);

    when(holidayProvider.fetch(JUNE)).thenReturn(FETCHED);
    queued.get(0).run();
    verify(cacheService).replace(JUNE, FETCHED);
  }

  @Test
  void slowProvider_stopsWaitingAndReturnsCache() {
    syncState(List.of(JUNE), List.of());

    assertThat(service(queued::add).findByMonth(JUNE)).extracting("name").containsExactly("저장된 선거일");
  }

  @Test
  void providerFailure_returnsCacheAndRetriesOnlyAfterDelay() {
    syncState(List.of(JUNE), List.of());
    when(holidayProvider.fetch(JUNE)).thenThrow(new IllegalStateException("외부 장애"));
    HolidayService service = service(Runnable::run);

    assertThat(service.findByMonth(JUNE)).extracting("name").containsExactly("저장된 선거일");
    service.findByMonth(JUNE);
    verify(holidayProvider, times(1)).fetch(JUNE);

    when(clock.instant()).thenReturn(Instant.EPOCH.plus(HolidayService.RETRY_DELAY));
    service.findByMonth(JUNE);
    verify(holidayProvider, times(2)).fetch(JUNE);
  }
}
