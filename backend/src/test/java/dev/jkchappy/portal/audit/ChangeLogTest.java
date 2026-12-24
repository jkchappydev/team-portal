package dev.jkchappy.portal.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.account.Account;
import dev.jkchappy.portal.account.AccountRepository;
import dev.jkchappy.portal.annualleave.AnnualLeaveBalance;
import dev.jkchappy.portal.annualleave.AnnualLeaveBalanceRepository;
import dev.jkchappy.portal.common.BaseEntity;
import dev.jkchappy.portal.document.Document;
import dev.jkchappy.portal.document.DocumentRepository;
import dev.jkchappy.portal.form.FormTemplate;
import dev.jkchappy.portal.form.FormTemplateRepository;
import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.MemberRepository;
import dev.jkchappy.portal.space.Space;
import dev.jkchappy.portal.space.SpaceRepository;
import dev.jkchappy.portal.space.SpaceService;
import dev.jkchappy.portal.team.TeamAdminService;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

// 등록·수정·삭제 이력이 로그인 사용자와 함께 남는지 실제 트랜잭션·트리거로 확인
@Import(TestcontainersConfig.class)
@SpringBootTest
class ChangeLogTest {

  // 이력을 남기지 않는 테이블과 이유 (새 테이블은 V69처럼 audit_log 트리거를 달거나 이유를 적고 여기에 추가)
  private static final Map<String, String> EXCLUDED = Map.ofEntries(
    Map.entry("change_log", "변경 이력 자체"),
    Map.entry("access_log", "접근 기록 자체"),
    Map.entry("flyway_schema_history", "마이그레이션 이력 자체"),
    Map.entry("document_block_change", "본문 변경 이력 자체 (바꾼 사람·시각 저장)"),
    Map.entry("document_read", "읽음 표시"),
    Map.entry("work_status_notice", "근무 상황 저장 때 자동으로 만드는 알림 (바꾼 사람·시각 저장)"),
    Map.entry("work_status_notice_read", "근무 상황 알림 확인 표시 (화면 조작마다 바뀌는 읽음 상태)"),
    Map.entry("work_status_notice_read_until", "근무 상황 알림 모두 확인 시각 (화면 조작마다 바뀌는 읽음 상태)"),
    Map.entry("document_mention", "본문에서 자동으로 뽑은 값 (언급한 사람·시각 저장)"),
    Map.entry("document_person", "document_property에서 자동으로 뽑은 값"),
    Map.entry("document_schedule", "본문에서 자동으로 뽑은 값"),
    Map.entry("unused_schedule", "쓰이지 않는 일정 자동 정리용 표시"),
    Map.entry("schedule_scan_pending", "본문 확인 작업 대기 목록"),
    Map.entry("page_block_backfill", "한 번만 쓰는 작업 대기 목록"),
    Map.entry("holiday", "외부 API 캐시"),
    Map.entry("holiday_month_sync", "외부 API 캐시"),
    Map.entry("server_metric_sample", "서버 지표 수집 값"),
    Map.entry("spring_session", "로그인 세션"),
    Map.entry("spring_session_attributes", "로그인 세션"));

  @Autowired
  private JdbcTemplate jdbc;
  @Autowired
  private TeamAdminService teams;
  @Autowired
  private SpaceService spaceService;
  @Autowired
  private SpaceRepository spaces;
  @Autowired
  private DocumentRepository documents;
  @Autowired
  private MemberRepository members;
  @Autowired
  private AccountRepository accounts;
  @Autowired
  private AnnualLeaveBalanceRepository leaves;
  @Autowired
  private FormTemplateRepository forms;
  @Autowired
  private EntityManagerFactory entityManagerFactory;
  @Autowired
  private PlatformTransactionManager transactionManager;

  private Long userId;
  private Long otherId;
  private String team;

  @BeforeEach
  void setUp() {
    userId = approvedMember();
    otherId = approvedMember();
    team = "이력" + UUID.randomUUID().toString().substring(0, 8);
    login(userId);
  }

  @AfterEach
  void tearDown() {
    AuditActor.clear();
  }

  private Long approvedMember() {
    Member member = members.save(Member.create("가상 팀원"));
    String subject = "audit-" + member.getId();
    Account account = Account.createPending(subject, subject + "@example.com", "가상 팀원", Instant.now());
    account.approve(member, member.getId(), Instant.now());
    accounts.save(account);
    return member.getId();
  }

  private void login(Long memberId) {
    AuditActor.set("audit-" + memberId);
  }

  private Long teamId(String name) {
    return jdbc.queryForObject("select id from team where name = ?", Long.class, name);
  }

  private List<Map<String, Object>> logs(String table, Object rowId) {
    return jdbc.queryForList("select action, actor_type, actor_id, old_values::text as old, new_values::text as new, changed_at "
      + "from change_log where table_name = ? and row_id = ? order by id", table, String.valueOf(rowId));
  }

  // 팀 등록·이름 변경·삭제(물리 삭제)를 각각 누가 언제 했는지 남김
  @Test
  void team_createRenameDelete_recordsActorAndTime() {
    teams.createTeam(team);
    Long id = teamId(team);
    Map<String, Object> created = jdbc.queryForMap("select * from team where id = ?", id);
    assertThat(created.get("created_by")).isEqualTo(userId);
    assertThat(created.get("updated_by")).isEqualTo(userId);
    assertThat(created.get("created_at")).isNotNull();

    login(otherId);
    teams.renameTeam(id, team + "2");
    Map<String, Object> renamed = jdbc.queryForMap("select * from team where id = ?", id);
    assertThat(renamed.get("created_by")).isEqualTo(userId);
    assertThat(renamed.get("created_at")).isEqualTo(created.get("created_at"));
    assertThat(renamed.get("updated_by")).isEqualTo(otherId);

    teams.createSubTeam(id, "하위");
    Long subId = jdbc.queryForObject("select id from sub_team where team_id = ?", Long.class, id);
    teams.deleteTeam(id);

    List<Map<String, Object>> logs = logs("team", id);
    assertThat(logs).extracting(l -> l.get("action")).containsExactly("INSERT", "UPDATE", "DELETE");
    assertThat(logs).extracting(l -> l.get("actor_id")).containsExactly(userId, otherId, otherId);
    assertThat(logs).allSatisfy(l -> {
      assertThat(l.get("actor_type")).isEqualTo("USER");
      assertThat(l.get("changed_at")).isNotNull();
    });
    // 수정은 바뀐 칸만, 삭제는 지운 행 전체
    assertThat((String) logs.get(1).get("old")).contains("\"name\": \"" + team + "\"").doesNotContain("sort_order");
    assertThat((String) logs.get(2).get("old")).contains(team + "2").contains("sort_order");
    // 연쇄 삭제된 하위 팀도 남음
    assertThat(logs("sub_team", subId)).extracting(l -> l.get("action")).containsExactly("INSERT", "DELETE");
  }

  // 순서만 바뀐 항목은 수정자로 남기지 않지만 이력에는 남음
  @Test
  void team_reorder_keepsUpdatedByButLogs() {
    teams.createTeam(team);
    Long id = teamId(team);
    login(otherId);

    teams.moveTeam(id, 0);

    assertThat(jdbc.queryForObject("select updated_by from team where id = ?", Long.class, id)).isEqualTo(userId);
    assertThat(logs("team", id)).extracting(l -> l.get("actor_id")).containsExactly(userId, otherId);
  }

  // 삭제 표시는 삭제자를 채우고, 복원하면 비움
  @Test
  void space_softDeleteAndRestore_recordsDeletedBy() {
    Long id = spaces.save(Space.create("이력 프로젝트", null, userId)).getId();
    login(otherId);

    spaceService.delete(id);
    assertThat(jdbc.queryForObject("select deleted_by from space where id = ?", Long.class, id)).isEqualTo(otherId);

    spaceService.restore(id);
    assertThat(jdbc.queryForObject("select deleted_by from space where id = ?", Long.class, id)).isNull();
    assertThat(logs("space", id)).extracting(l -> l.get("actor_id")).containsExactly(userId, otherId, otherId);
  }

  // 팀원 삭제는 날짜만 있던 것에 시각과 삭제자를 더함
  @Test
  void member_delete_recordsDeletedAtAndBy() {
    Long target = approvedMember();
    new TransactionTemplate(transactionManager).executeWithoutResult(status ->
      jdbc.update("update member set deleted_on = current_date, active = false where id = ?", target));

    Map<String, Object> row = jdbc.queryForMap("select deleted_at, deleted_by from member where id = ?", target);
    assertThat(row.get("deleted_at")).isNotNull();
    assertThat(row.get("deleted_by")).isEqualTo(userId);
  }

  // 본문 자동 저장은 이력을 쌓지 않고, 제목 변경과 영구 삭제는 본문 없이 남김
  @Test
  void document_contentSave_isNotLogged() {
    Long spaceId = spaces.save(Space.create("이력 프로젝트", null, userId)).getId();
    Long id = documents.save(Document.create(spaceId, "처음 제목", userId)).getId();
    var tx = new TransactionTemplate(transactionManager);
    tx.executeWithoutResult(s -> jdbc.update("update document set content_state = '\\x0102', plain_text = '비공개본문', updated_at = now() where id = ?", id));
    assertThat(logs("document", id)).hasSize(1);

    tx.executeWithoutResult(s -> jdbc.update("update document set title = '바꾼 제목' where id = ?", id));
    tx.executeWithoutResult(s -> jdbc.update("delete from document where id = ?", id));

    List<Map<String, Object>> logs = logs("document", id);
    assertThat(logs).extracting(l -> l.get("action")).containsExactly("INSERT", "UPDATE", "DELETE");
    assertThat((String) logs.get(2).get("old")).contains("바꾼 제목").doesNotContain("비공개본문").doesNotContain("content_state");
  }

  // 링크 계정 정보는 바뀐 사실만 남기고 값은 남기지 않음
  @Test
  void link_accountInfo_isHidden() {
    var tx = new TransactionTemplate(transactionManager);
    Long id = tx.execute(s -> jdbc.queryForObject("insert into sidebar_link (title, url, sort_order, account_info, created_by, created_at, updated_at) "
      + "values ('링크', 'https://example.com', 0, '암호값1', ?, now(), now()) returning id", Long.class, userId));
    tx.executeWithoutResult(s -> jdbc.update("update sidebar_link set account_info = '암호값2' where id = ?", id));

    List<Map<String, Object>> logs = logs("sidebar_link", id);
    assertThat(logs).hasSize(2);
    assertThat(logs.toString()).doesNotContain("암호값");
    assertThat((String) logs.get(1).get("new")).contains("account_info");
  }

  // 로그인 사용자가 없는 앱 작업은 SYSTEM, 앱을 거치지 않은 SQL은 DB로 구분하고, 앞 요청의 사용자가 남지 않음
  @Test
  void actorType_distinguishesSystemAndDirectSql() {
    teams.createTeam(team);
    Long id = teamId(team);
    AuditActor.clear();

    teams.renameTeam(id, team + "2");
    jdbc.update("update team set name = ? where id = ?", team + "3", id);

    List<Map<String, Object>> logs = logs("team", id);
    assertThat(logs).extracting(l -> l.get("actor_type")).containsExactly("USER", "SYSTEM", "DB");
    assertThat(logs).extracting(l -> l.get("actor_id")).containsExactly(userId, null, null);
    // 바꾼 사람을 모르면 앞 사람 이름을 남겨 두지 않고 비움
    assertThat(jdbc.queryForObject("select updated_by from team where id = ?", Long.class, id)).isNull();
  }

  // 실패해 되돌린 작업은 이력도 남지 않음
  @Test
  void rollback_leavesNoLog() {
    new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
      teams.createTeam(team);
      status.setRollbackOnly();
    });

    assertThat(jdbc.queryForObject("select count(*) from change_log where new_values ->> 'name' = ?", Integer.class, team)).isZero();
  }

  // JPA로 저장하면 BaseEntity가 등록·수정 시각과 작업자를 채움 (등록자는 이후 바뀌지 않음)
  @Test
  void jpaEntity_isAudited() {
    Long id = leaves.save(AnnualLeaveBalance.create(userId, 2026, BigDecimal.TEN, BigDecimal.ZERO)).getId();
    AnnualLeaveBalance created = leaves.findById(id).orElseThrow();
    assertThat(created.getCreatedBy()).isEqualTo(userId);
    assertThat(created.getUpdatedBy()).isEqualTo(userId);
    assertThat(created.getCreatedAt()).isNotNull();

    login(otherId);
    new TransactionTemplate(transactionManager).executeWithoutResult(s ->
      leaves.findById(id).orElseThrow().change(BigDecimal.ONE, BigDecimal.ZERO));

    AnnualLeaveBalance changed = leaves.findById(id).orElseThrow();
    assertThat(changed.getCreatedBy()).isEqualTo(userId);
    assertThat(changed.getCreatedAt()).isEqualTo(created.getCreatedAt());
    assertThat(changed.getUpdatedBy()).isEqualTo(otherId);
    assertThat(changed.getUpdatedAt()).isAfter(created.getUpdatedAt());
  }

  // 등록자 칸이 uploaded_by인 테이블도 같은 기준으로 채움
  @Test
  void jpaEntity_uploadedBy_isMappedToCreatedBy() {
    Long id = forms.save(FormTemplate.create("서식.pdf", UUID.randomUUID().toString(), "application/pdf", 1, 0, userId)).getId();

    assertThat(jdbc.queryForObject("select uploaded_by from form_template where id = ?", Long.class, id)).isEqualTo(userId);
    assertThat(forms.findById(id).orElseThrow().getCreatedBy()).isEqualTo(userId);
  }

  // 순서·위치·삭제 표시는 페이지의 최종 수정으로 보지 않음 (최근 수정·읽지 않음 표시가 바뀌지 않게)
  @Test
  void document_moveAndDelete_keepsUpdated() {
    Document doc = newDocument();
    login(otherId);
    new TransactionTemplate(transactionManager).executeWithoutResult(s -> {
      Document found = documents.findById(doc.getId()).orElseThrow();
      found.changeSortOrder(7);
      found.softDelete();
    });

    Document moved = documents.findById(doc.getId()).orElseThrow();
    assertThat(moved.getSortOrder()).isEqualTo(7);
    assertThat(moved.getUpdatedBy()).isEqualTo(userId);
    assertThat(moved.getUpdatedAt()).isEqualTo(doc.getUpdatedAt());
    assertThat(jdbc.queryForObject("select deleted_by from document where id = ?", Long.class, doc.getId())).isEqualTo(otherId);
    assertThat(logs("document", doc.getId())).extracting(l -> l.get("actor_id")).containsExactly(userId, otherId);
  }

  // 프로젝트 이름에 맞춘 제목 동기화는 수정자를 바꾸지 않음
  @Test
  void document_changeTitle_keepsUpdated() {
    Document doc = newDocument();
    login(otherId);
    new TransactionTemplate(transactionManager).executeWithoutResult(s ->
      documents.findById(doc.getId()).orElseThrow().changeTitle("새 이름"));

    Document renamed = documents.findById(doc.getId()).orElseThrow();
    assertThat(renamed.getTitle()).isEqualTo("새 이름");
    assertThat(renamed.getUpdatedBy()).isEqualTo(userId);
    assertThat(renamed.getUpdatedAt()).isEqualTo(doc.getUpdatedAt());
  }

  // 협업 서버 저장은 로그인 정보가 없으므로 넘겨받은 편집자를 그대로 남김
  @Test
  void document_collabSave_keepsGivenEditor() {
    Document doc = newDocument();
    AuditActor.clear();
    new TransactionTemplate(transactionManager).executeWithoutResult(s ->
      documents.updateContent(doc.getId(), new byte[] {1}, "본문", otherId, java.time.Instant.now()));

    Document saved = documents.findById(doc.getId()).orElseThrow();
    assertThat(saved.getUpdatedBy()).isEqualTo(otherId);
    assertThat(saved.getUpdatedAt()).isAfter(doc.getUpdatedAt());
  }

  private Document newDocument() {
    Long spaceId = spaces.save(Space.create("이력 프로젝트", null, userId)).getId();
    Long id = documents.save(Document.create(spaceId, "제목", userId)).getId();
    return documents.findById(id).orElseThrow();
  }

  // 관리 대상 Entity는 BaseEntity를 상속하고, 제외한 Entity는 변경 이력 제외 목록이나 본문 스냅샷뿐임
  @Test
  void everyManagedEntity_extendsBaseEntity() {
    List<String> notManaged = entityManagerFactory.getMetamodel().getEntities().stream()
      .map(type -> type.getJavaType())
      .filter(type -> !BaseEntity.class.isAssignableFrom(type))
      .map(type -> type.getAnnotation(Table.class).name())
      .filter(name -> !EXCLUDED.containsKey(name))
      .toList();

    // document_snapshot은 추가만 하는 본문 이력이라 만든 사람·시각을 직접 가짐
    assertThat(notManaged).containsExactly("document_snapshot");
  }

  // 새 테이블을 만들 때 이력 설정을 빠뜨리지 않게 함
  @Test
  void everyTable_isLoggedOrExcludedWithReason() {
    List<String> missing = jdbc.queryForList("select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace "
      + "and c.relkind = 'r' and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'audit_log')", String.class);

    assertThat(missing).as("audit_log 트리거가 없는 테이블").containsExactlyInAnyOrderElementsOf(EXCLUDED.keySet());
  }
}
