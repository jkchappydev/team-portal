package dev.jkchappy.portal.workstatus;

import static dev.jkchappy.portal.workstatus.HalfDayPeriod.AM;
import static dev.jkchappy.portal.workstatus.HalfDayPeriod.PM;
import static dev.jkchappy.portal.workstatus.WorkStatusType.BUSINESS_TRIP;
import static dev.jkchappy.portal.workstatus.WorkStatusType.HALF_DAY;
import static dev.jkchappy.portal.workstatus.WorkStatusType.LEAVE;
import static dev.jkchappy.portal.workstatus.WorkStatusType.OFFICIAL_LEAVE;
import static dev.jkchappy.portal.workstatus.WorkStatusType.OTHER;
import static dev.jkchappy.portal.workstatus.WorkStatusType.OUTSIDE_WORK;
import static dev.jkchappy.portal.workstatus.WorkStatusType.QUARTER_DAY;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class WorkStatusConflictTest {

  private static boolean conflicts(WorkStatusType a, HalfDayPeriod ap, WorkStatusType b, HalfDayPeriod bp) {
    // 순서와 관계없이 같은 결과
    boolean result = WorkStatusConflict.conflicts(a, ap, b, bp);
    assertThat(WorkStatusConflict.conflicts(b, bp, a, ap)).isEqualTo(result);
    return result;
  }

  @Test
  void fullDayLeave_conflictsWithEverything() {
    for (WorkStatusType other : WorkStatusType.values()) {
      assertThat(conflicts(LEAVE, null, other, AM)).as(other.name()).isTrue();
    }
    // 오전/오후 없는 공가도 하루 전체
    assertThat(conflicts(OFFICIAL_LEAVE, null, QUARTER_DAY, PM)).isTrue();
    assertThat(conflicts(OFFICIAL_LEAVE, null, OUTSIDE_WORK, null)).isTrue();
  }

  @Test
  void halfDays_conflictOnlyInSameHalf() {
    assertThat(conflicts(HALF_DAY, AM, QUARTER_DAY, AM)).isTrue();
    assertThat(conflicts(HALF_DAY, AM, HALF_DAY, AM)).isTrue();
    assertThat(conflicts(OFFICIAL_LEAVE, PM, QUARTER_DAY, PM)).isTrue();
    assertThat(conflicts(HALF_DAY, AM, QUARTER_DAY, PM)).isFalse();
    assertThat(conflicts(HALF_DAY, AM, HALF_DAY, PM)).isFalse();
  }

  @Test
  void workAndOther_allowedWithHalfDayOffAndEachOther() {
    assertThat(conflicts(HALF_DAY, PM, OTHER, null)).isFalse();
    assertThat(conflicts(QUARTER_DAY, AM, OUTSIDE_WORK, null)).isFalse();
    assertThat(conflicts(OTHER, null, OTHER, null)).isFalse();
    assertThat(conflicts(BUSINESS_TRIP, null, OUTSIDE_WORK, null)).isFalse();
  }

  // 연차는 오전/오후 값이 넘어와도 하루 전체로 봄
  @Test
  void leaveIgnoresPeriod() {
    assertThat(WorkStatusConflict.slotOf(LEAVE, AM)).isEqualTo(WorkStatusConflict.Slot.FULL);
    assertThat(WorkStatusConflict.describe(LEAVE, AM)).isEqualTo("연차");
    assertThat(WorkStatusConflict.describe(HALF_DAY, PM)).isEqualTo("반차(오후)");
  }

  @Test
  void subjectParticle_followsFinalConsonant() {
    assertThat(WorkStatusConflict.subjectParticle("연차")).isEqualTo("가");
    assertThat(WorkStatusConflict.subjectParticle("반차(오전)")).isEqualTo("이");
    assertThat(WorkStatusConflict.subjectParticle("반차(오후)")).isEqualTo("가");
    assertThat(WorkStatusConflict.subjectParticle("공가")).isEqualTo("가");
  }
}
