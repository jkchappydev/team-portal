package dev.jkchappy.portal.workstatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.account.Account;
import dev.jkchappy.portal.account.AccountRepository;
import dev.jkchappy.portal.audit.AuditActor;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.workstatus.dto.WorkStatusHistoryResponse;
import dev.jkchappy.portal.workstatus.dto.WorkStatusHistoryResponse.Snapshot;
import dev.jkchappy.portal.workstatus.dto.WorkStatusRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

// 실제 트리거가 남긴 change_log로 변경 이력을 만드는지 확인
@Import(TestcontainersConfig.class)
@SpringBootTest
class WorkStatusHistoryServiceTest {

  private static final LocalDate DAY = LocalDate.of(2026, 12, 21);

  @Autowired private WorkStatusHistoryService history;
  @Autowired private WorkStatusService workStatuses;
  @Autowired private MemberRepository members;
  @Autowired private AccountRepository accounts;
  @Autowired private JdbcTemplate jdbc;

  private Long userId;
  private Long adminId;

  @BeforeEach
  void setUp() {
    userId = approvedMember("홍길동", false);
    adminId = approvedMember("이순신", true);
    login(userId);
  }

  @AfterEach
  void tearDown() {
    AuditActor.clear();
  }

  private Long approvedMember(String name, boolean admin) {
    Member member = Member.create(name);
    if (admin) member.grantAdmin();
    members.save(member);
    String subject = "ws-history-" + member.getId();
    Account account = Account.createPending(subject, subject + "@example.com", name, Instant.now());
    account.approve(member, member.getId(), Instant.now());
    accounts.save(account);
    return member.getId();
  }

  private void login(Long memberId) {
    AuditActor.set("ws-history-" + memberId);
  }

  private WorkStatusRequest request(Long memberId, WorkStatusType type, LocalDate end, HalfDayPeriod period) {
    return new WorkStatusRequest(memberId, type, DAY, end, period, null, null, null, null);
  }

  private static Snapshot shown(String label, LocalDate end) {
    return new Snapshot(label, DAY, end);
  }

  // 등록 → 수정 두 번을 최근순으로, 수정마다 그때의 전후 내용과 바꾼 사람을 보여 줌
  @Test
  void findByWorkStatus_rebuildsBeforeAndAfterOfEachChange() {
    Long id = workStatuses.create(request(userId, WorkStatusType.LEAVE, DAY, null), userId).id();
    workStatuses.update(id, request(userId, WorkStatusType.LEAVE, DAY.plusDays(1), null), userId);
    login(adminId);
    workStatuses.update(id, request(userId, WorkStatusType.OFFICIAL_LEAVE, DAY.plusDays(1), null), adminId);

    List<WorkStatusHistoryResponse> items = history.findByWorkStatus(id, userId);

    assertThat(items).extracting(WorkStatusHistoryResponse::action)
      .containsExactly(WorkStatusAction.UPDATED, WorkStatusAction.UPDATED, WorkStatusAction.CREATED);
    assertThat(items).extracting(WorkStatusHistoryResponse::actorName).containsExactly("이순신", "홍길동", "홍길동");
    assertThat(items.get(0).before()).isEqualTo(shown("연차", DAY.plusDays(1)));
    assertThat(items.get(0).after()).isEqualTo(shown("공가", DAY.plusDays(1)));
    assertThat(items.get(1).before()).isEqualTo(shown("연차", DAY));
    assertThat(items.get(1).after()).isEqualTo(shown("연차", DAY.plusDays(1)));
    assertThat(items.get(2).before()).isNull();
    assertThat(items.get(2).after()).isEqualTo(shown("연차", DAY));
  }

  // 대상자의 이력에는 지운 근무 상황도 나오고 다른 팀원 것은 섞이지 않음
  @Test
  void findByMember_includesDeletedOnly_ofThatMember() {
    Long id = workStatuses.create(request(userId, WorkStatusType.HALF_DAY, DAY, HalfDayPeriod.AM), userId).id();
    workStatuses.delete(id, userId);
    login(adminId);
    workStatuses.create(request(adminId, WorkStatusType.LEAVE, DAY, null), adminId);

    List<WorkStatusHistoryResponse> items = history.findByMember(userId, userId);

    assertThat(items).extracting(WorkStatusHistoryResponse::action)
      .containsExactly(WorkStatusAction.DELETED, WorkStatusAction.CREATED);
    assertThat(items.get(0).before().label()).isEqualTo("반차(오전)");
    assertThat(items.get(0).after()).isNull();
  }

  // 대상자를 바꾼 수정은 전후 이름을 함께 표시
  @Test
  void findByWorkStatus_memberChanged_showsNames() {
    login(adminId);
    Long id = workStatuses.create(request(userId, WorkStatusType.LEAVE, DAY, null), adminId).id();
    workStatuses.update(id, request(adminId, WorkStatusType.LEAVE, DAY, null), adminId);

    WorkStatusHistoryResponse updated = history.findByWorkStatus(id, adminId).get(0);

    assertThat(updated.before().label()).isEqualTo("홍길동 연차");
    assertThat(updated.after().label()).isEqualTo("이순신 연차");
  }

  // 이력 저장 전에 등록된 행: 행에 남은 등록자·시각으로 등록만 보완, 그 뒤 수정됐으면 등록 당시 내용은 비움
  @Test
  void rowsBeforeChangeLog_areFilledFromRowItself() {
    Long untouched = workStatuses.create(request(userId, WorkStatusType.LEAVE, DAY, null), userId).id();
    Long edited = workStatuses.create(new WorkStatusRequest(userId, WorkStatusType.LEAVE, DAY.plusDays(7),
      DAY.plusDays(7), null, null, null, null, null), userId).id();
    jdbc.update("update work_status set created_at = now() - interval '20 days', updated_at = now() - interval '10 days' where id = ?", edited);
    jdbc.update("delete from change_log where table_name = 'work_status' and row_id in (?, ?)",
      String.valueOf(untouched), String.valueOf(edited));

    assertThat(history.findByWorkStatus(untouched, userId)).singleElement().satisfies(item -> {
      assertThat(item.action()).isEqualTo(WorkStatusAction.CREATED);
      assertThat(item.actorName()).isEqualTo("홍길동");
      assertThat(item.after()).isEqualTo(shown("연차", DAY));
    });
    List<WorkStatusHistoryResponse> items = history.findByWorkStatus(edited, userId);
    assertThat(items).extracting(WorkStatusHistoryResponse::action)
      .containsExactly(WorkStatusAction.UPDATED, WorkStatusAction.CREATED);
    assertThat(items.get(0).before()).isNull();
    assertThat(items.get(0).after().label()).isEqualTo("연차");
    assertThat(items.get(1).after()).isNull();
    assertThat(history.findByMember(userId, userId)).hasSize(3);
  }

  // 최대 20건까지만, 가장 최근 것부터
  @Test
  void findByWorkStatus_limitsToLatest() {
    Long id = workStatuses.create(request(userId, WorkStatusType.LEAVE, DAY, null), userId).id();
    for (int i = 1; i <= 22; i++) {
      workStatuses.update(id, request(userId, WorkStatusType.OFFICIAL_LEAVE, DAY.plusDays(i), null), userId);
    }

    List<WorkStatusHistoryResponse> items = history.findByWorkStatus(id, userId);

    assertThat(items).hasSize(WorkStatusHistoryService.MAX_ITEMS)
      .allMatch(item -> item.action() == WorkStatusAction.UPDATED);
    assertThat(items.get(0).after().endDate()).isEqualTo(DAY.plusDays(22));
  }

  @Test
  void otherMembersHistory_requiresAdmin() {
    login(adminId);
    Long id = workStatuses.create(request(adminId, WorkStatusType.LEAVE, DAY, null), adminId).id();

    assertThatThrownBy(() -> history.findByMember(adminId, userId))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    assertThatThrownBy(() -> history.findByWorkStatus(id, userId))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    assertThatThrownBy(() -> history.findByWorkStatus(-1L, userId))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    assertThat(history.findByMember(userId, adminId)).isEmpty();
  }
}
