package dev.jkchappy.portal.holiday;

import dev.jkchappy.portal.holiday.HolidayCacheService.SyncState;
import dev.jkchappy.portal.holiday.dto.HolidayResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

// 공휴일 조회: DB에 저장해 둔 값을 보여 주고, 외부 API는 별도 스레드에서만 호출
// (DB 트랜잭션 안에서 부르면 외부 응답을 기다리는 동안 연결을 잡고 있으므로 트랜잭션 밖에서 호출할 것)
@Service
@Slf4j
public class HolidayService {

  // 받지 못한 달은 이 시간이 지난 뒤에만 다시 시도 (외부 장애 때 조회마다 기다리지 않게)
  static final Duration RETRY_DELAY = Duration.ofMinutes(10);
  // 처음 보는 달을 받을 때 화면이 기다리는 최대 시간
  private static final Duration MAX_WAIT = Duration.ofSeconds(6);
  // 외부 API 동시 호출 수
  private static final int SYNC_THREADS = 4;

  private final HolidayCacheService cacheService;
  private final HolidayProvider holidayProvider;
  private final Clock clock;
  private final Executor executor;
  private final Duration maxWait;
  // 지금 받고 있는 달 (여러 명이 같은 달을 열어도 한 번만 호출)
  private final Map<YearMonth, CompletableFuture<Void>> syncing = new ConcurrentHashMap<>();
  private final Map<YearMonth, Instant> retryAt = new ConcurrentHashMap<>();

  @Autowired
  public HolidayService(HolidayCacheService cacheService, HolidayProvider holidayProvider, Clock clock) {
    this(cacheService, holidayProvider, clock, Executors.newFixedThreadPool(SYNC_THREADS,
      Thread.ofPlatform().name("holiday-sync-", 0).daemon().factory()), MAX_WAIT);
  }

  HolidayService(HolidayCacheService cacheService, HolidayProvider holidayProvider, Clock clock, Executor executor,
    Duration maxWait) {
    this.cacheService = cacheService;
    this.holidayProvider = holidayProvider;
    this.clock = clock;
    this.executor = executor;
    this.maxWait = maxWait;
  }

  public List<HolidayResponse> findByMonth(YearMonth yearMonth) {
    return findBetween(yearMonth.atDay(1), yearMonth.atEndOfMonth());
  }

  // 받은 적 없는 달만 잠시 기다리고, 오래된 달은 저장된 값을 바로 보여 주면서 뒤에서 갱신
  public List<HolidayResponse> findBetween(LocalDate start, LocalDate end) {
    if (holidayProvider.isEnabled()) {
      YearMonth last = YearMonth.from(end);
      SyncState state = cacheService.findSyncState(
        Stream.iterate(YearMonth.from(start), month -> !month.isAfter(last), month -> month.plusMonths(1)).toList());
      List<CompletableFuture<Void>> missing = state.missing().stream().map(this::sync).toList();
      state.stale().forEach(this::sync);
      await(missing);
    }
    return cacheService.findBetween(start, end).stream().map(HolidayResponse::from).toList();
  }

  private CompletableFuture<Void> sync(YearMonth month) {
    Instant retry = retryAt.get(month);
    if (retry != null && clock.instant().isBefore(retry)) {
      return CompletableFuture.completedFuture(null);
    }
    CompletableFuture<Void> started = new CompletableFuture<>();
    CompletableFuture<Void> running = syncing.putIfAbsent(month, started);
    if (running != null) {
      return running;
    }
    executor.execute(() -> {
      try {
        cacheService.replace(month, holidayProvider.fetch(month));
        retryAt.remove(month);
      } catch (RuntimeException e) {
        retryAt.put(month, clock.instant().plus(RETRY_DELAY));
        log.warn("공휴일 동기화 실패: {}", month, e);
      } finally {
        syncing.remove(month);
        started.complete(null);
      }
    });
    return started;
  }

  private void await(List<CompletableFuture<Void>> syncs) {
    if (syncs.isEmpty()) {
      return;
    }
    try {
      CompletableFuture.allOf(syncs.toArray(CompletableFuture[]::new)).get(maxWait.toMillis(), TimeUnit.MILLISECONDS);
    } catch (TimeoutException e) {
      log.warn("공휴일 동기화가 늦어 저장된 값으로 응답");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (ExecutionException e) {
      throw new IllegalStateException(e);
    }
  }
}
