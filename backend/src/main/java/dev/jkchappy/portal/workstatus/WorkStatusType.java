package dev.jkchappy.portal.workstatus;

import lombok.Getter;

// 근무 상황 종류 (선언 순서가 하루 안 정렬 순서)
@Getter
public enum WorkStatusType {
  LEAVE("연차"),
  HALF_DAY("반차"),
  QUARTER_DAY("반반차"),
  // 공가(예비군·민방위·경조 등): 쉬는 날이지만 연차에서 빼지 않음 (하루·기간 또는 오전/오후 반차)
  OFFICIAL_LEAVE("공가"),
  BUSINESS_TRIP("출장"),
  OUTSIDE_WORK("외근"),
  OTHER("기타");

  private final String displayName;

  WorkStatusType(String displayName) {
    this.displayName = displayName;
  }

  // 쉬는 날(휴무) 종류: 하루 중 시간대를 차지해 같은 날 겹치는 휴무와 함께 둘 수 없음 (WorkStatusConflict)
  // 출장·외근은 근무, 기타는 자유 입력(시간대 없음)이라 휴무가 아님
  public boolean isDayOff() {
    return this == LEAVE || this == HALF_DAY || this == QUARTER_DAY || this == OFFICIAL_LEAVE;
  }

  // 오전/오후를 저장하는 종류 (연차는 하루 단위라 저장하지 않음)
  public boolean usesHalfDayPeriod() {
    return this == HALF_DAY || this == QUARTER_DAY || this == OFFICIAL_LEAVE;
  }
}
