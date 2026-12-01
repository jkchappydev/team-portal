package dev.jkchappy.portal.workstatus;

// 같은 팀원·같은 날짜에 함께 둘 수 없는 근무 상황 조합 판단
// 휴무는 하루 중 차지하는 시간대(하루 전체·오전·오후)로 보고, 시간대가 겹치면 함께 둘 수 없음
// 하루 전체 휴무(연차, 오전/오후 없는 공가)인 날에는 기타·출장·외근도 둘 수 없음
// 반나절 휴무인 날의 기타·출장·외근은 나머지 반나절 일로 보고 허용 (예: 기타(생일반차) + 오후 반차)
final class WorkStatusConflict {

  private WorkStatusConflict() {
  }

  // 휴무가 차지하는 시간대 (휴무가 아니면 NONE)
  enum Slot { NONE, FULL, AM, PM }

  static Slot slotOf(WorkStatusType type, HalfDayPeriod period) {
    if (!type.isDayOff()) return Slot.NONE;
    HalfDayPeriod effective = type.usesHalfDayPeriod() ? period : null;
    if (effective == null) return Slot.FULL;
    return effective == HalfDayPeriod.AM ? Slot.AM : Slot.PM;
  }

  // 날짜가 겹치는 두 근무 상황을 함께 둘 수 없는지
  static boolean conflicts(WorkStatusType aType, HalfDayPeriod aPeriod, WorkStatusType bType, HalfDayPeriod bPeriod) {
    Slot a = slotOf(aType, aPeriod);
    Slot b = slotOf(bType, bPeriod);
    if (a == Slot.NONE && b == Slot.NONE) return false;
    if (a == Slot.FULL || b == Slot.FULL) return true;
    if (a == Slot.NONE || b == Slot.NONE) return false;
    return a == b;
  }

  // 안내 문구용 표기 (예: "반차(오전)", "연차")
  static String describe(WorkStatusType type, HalfDayPeriod period) {
    HalfDayPeriod effective = type.usesHalfDayPeriod() ? period : null;
    return effective == null ? type.getDisplayName() : type.getDisplayName() + "(" + effective.getDisplayName() + ")";
  }

  // 받침 유무에 맞춘 조사 (이/가)
  static String subjectParticle(String word) {
    for (int i = word.length() - 1; i >= 0; i--) {
      char c = word.charAt(i);
      if (c >= '가' && c <= '힣') {
        return (c - '가') % 28 == 0 ? "가" : "이";
      }
    }
    return "이(가)";
  }
}
