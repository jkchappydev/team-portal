package dev.jkchappy.portal.seatchart;

import java.time.Instant;

// 자리 배치도 정보 (없으면 exists=false), version은 이미지 주소에 붙여 바뀌면 브라우저 캐시를 새로 받게 함
public record SeatChartInfo(boolean exists, Long version, Instant updatedAt, String updatedByName) {

  static SeatChartInfo none() {
    return new SeatChartInfo(false, null, null, null);
  }
}
