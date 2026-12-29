package dev.jkchappy.portal.holiday;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class HolidayCacheService {

  private static final Duration CACHE_DURATION = Duration.ofHours(24);

  private final HolidayRepository holidayRepository;
  private final HolidayMonthSyncRepository syncRepository;
  private final Clock clock;

  // missing: 받은 적 없는 달, stale: 받은 지 오래된 달
  public record SyncState(List<YearMonth> missing, List<YearMonth> stale) {
  }

  @Transactional(readOnly = true)
  public List<Holiday> findBetween(LocalDate start, LocalDate end) {
    return holidayRepository.findByHolidayDateBetweenOrderByHolidayDateAscNameAsc(start, end);
  }

  // 여러 달의 동기화 상태를 쿼리 한 번으로 확인
  @Transactional(readOnly = true)
  public SyncState findSyncState(List<YearMonth> months) {
    Instant threshold = clock.instant().minus(CACHE_DURATION);
    Map<String, Instant> syncedAt = syncRepository.findAllById(months.stream().map(YearMonth::toString).toList()).stream()
      .collect(Collectors.toMap(HolidayMonthSync::getYearMonth, HolidayMonthSync::getSyncedAt));
    List<YearMonth> missing = new ArrayList<>();
    List<YearMonth> stale = new ArrayList<>();
    for (YearMonth month : months) {
      Instant at = syncedAt.get(month.toString());
      if (at == null) missing.add(month);
      else if (!at.isAfter(threshold)) stale.add(month);
    }
    return new SyncState(missing, stale);
  }

  // 읽기 전용 트랜잭션 안에서 불려도 캐시를 저장할 수 있게 별도 트랜잭션으로 커밋
  // 저장이 실패해도 호출한 쪽 트랜잭션은 롤백 대상으로 표시되지 않음
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void replace(YearMonth yearMonth, List<HolidayData> data) {
    Instant now = clock.instant();
    holidayRepository.deleteByHolidayDateBetween(yearMonth.atDay(1), yearMonth.atEndOfMonth());
    // 삭제를 먼저 반영하지 않으면 같은 공휴일을 다시 넣을 때 중복 오류로 갱신이 실패함
    holidayRepository.flush();
    holidayRepository.saveAll(data.stream()
      .map(item -> Holiday.create(item.date(), item.name(), now))
      .toList());
    syncRepository.save(HolidayMonthSync.create(yearMonth, now));
  }
}
