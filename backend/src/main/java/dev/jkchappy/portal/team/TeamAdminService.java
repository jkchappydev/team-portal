package dev.jkchappy.portal.team;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 팀·소속(하위 팀) 추가·이름 변경·삭제·순서 변경 (관리자 전용)
// 팀원·프로젝트·링크·외부 연락처는 팀 이름을 저장하므로 이름을 바꾸면 그 값도 함께 바꾸고, 쓰는 곳이 있으면 지우지 않음
@Service
@RequiredArgsConstructor
public class TeamAdminService {

  private final JdbcTemplate jdbcTemplate;

  private record Row(Long id, String name) {
  }

  @Transactional(readOnly = true)
  public List<TeamAdminItem> list() {
    Map<Long, List<TeamAdminItem.SubTeam>> subs = new LinkedHashMap<>();
    jdbcTemplate.query("select s.team_id, s.id, s.name, (select count(*) from member m join team t on t.id = s.team_id "
        + "where m.team = t.name and m.sub_team = s.name and m.deleted_on is null) from sub_team s order by s.sort_order, s.id",
      rs -> {
        subs.computeIfAbsent(rs.getLong(1), key -> new ArrayList<>())
          .add(new TeamAdminItem.SubTeam(rs.getLong(2), rs.getString(3), rs.getInt(4)));
      });
    return jdbcTemplate.query("select t.id, t.name, (select count(*) from member m where m.team = t.name and m.deleted_on is null) "
        + "from team t order by t.sort_order, t.id",
      (rs, i) -> new TeamAdminItem(rs.getLong(1), rs.getString(2), rs.getInt(3), subs.getOrDefault(rs.getLong(1), List.of())));
  }

  @Transactional(readOnly = true)
  public String departmentName() {
    return jdbcTemplate.queryForObject("select name from department where id = 1", String.class);
  }

  // 맨 위 부서 이름 변경, 부서원에 저장된 부서 이름도 함께 바꿈
  @Transactional
  public String renameDepartment(String name) {
    String value = normalize(name);
    String old = jdbcTemplate.queryForObject("select name from department where id = 1 for update", String.class);
    if (old.equals(value)) return value;
    jdbcTemplate.update("update department set name = ? where id = 1", value);
    jdbcTemplate.update("update member set department = ? where department = ?", value, old);
    return value;
  }

  // 새 팀은 맨 아래
  @Transactional
  public void createTeam(String name) {
    String value = normalize(name);
    lockTeams();
    if (count("select count(*) from team where name = ?", value) > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이미 있는 팀 이름입니다.");
    }
    jdbcTemplate.update("insert into team (name, sort_order) values (?, (select coalesce(max(sort_order), -1) + 1 from team))", value);
  }

  // 팀 이름을 쓰는 곳(팀원 소속, 프로젝트·링크의 팀, 외부 연락처 등록팀, 화면의 팀 선택값)을 함께 바꿈
  @Transactional
  public void renameTeam(Long id, String name) {
    String value = normalize(name);
    lockTeams();
    Row team = team(id);
    if (team.name().equals(value)) return;
    if (count("select count(*) from team where name = ?", value) > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이미 있는 팀 이름입니다.");
    }
    jdbcTemplate.update("update team set name = ? where id = ?", value, id);
    jdbcTemplate.update("update member set team = ? where team = ?", value, team.name());
    jdbcTemplate.update("update space set team = ? where team = ?", value, team.name());
    jdbcTemplate.update("update sidebar_link set team = ? where team = ?", value, team.name());
    jdbcTemplate.update("update external_contact set registration_team = ? where registration_team = ?", value, team.name());
  }

  // 팀원·프로젝트·링크·연락처가 쓰고 있으면 지우지 않음 (먼저 옮기거나 팀을 바꿔야 함)
  @Transactional
  public void deleteTeam(Long id) {
    lockTeams();
    Row team = team(id);
    List<String> usages = new ArrayList<>();
    addUsage(usages, "부서원", "명", count("select count(*) from member where team = ? and deleted_on is null", team.name()));
    addUsage(usages, "프로젝트·페이지", "개", count("select count(*) from space where team = ?", team.name()));
    addUsage(usages, "링크", "개", count("select count(*) from sidebar_link where team = ?", team.name()));
    addUsage(usages, "외부 연락처", "건", count("select count(*) from external_contact where registration_team = ?", team.name()));
    if (!usages.isEmpty()) {
      throw new BusinessException(ErrorCode.INVALID_INPUT,
        "부서에 소속된 " + String.join(", ", usages) + "이 남아 있습니다.\n다른 부서로 이동한 후 삭제해 주세요.");
    }
    jdbcTemplate.update("delete from team where id = ?", id);
    reorder("select id from team order by sort_order, id", "update team set sort_order = ? where id = ?");
  }

  @Transactional
  public void moveTeam(Long id, int index) {
    lockTeams();
    team(id);
    move(jdbcTemplate.queryForList("select id from team order by sort_order, id", Long.class), id, index,
      "update team set sort_order = ? where id = ?");
  }

  // 새 소속은 그 팀의 맨 아래
  @Transactional
  public void createSubTeam(Long teamId, String name) {
    String value = normalize(name);
    lockTeams();
    team(teamId);
    if (count("select count(*) from sub_team where team_id = ? and name = ?", teamId, value) > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이 팀에 이미 있는 소속 이름입니다.");
    }
    jdbcTemplate.update("insert into sub_team (team_id, name, sort_order) values (?, ?, "
      + "(select coalesce(max(sort_order), -1) + 1 from sub_team where team_id = ?))", teamId, value, teamId);
  }

  // 그 소속인 팀원의 소속 값도 함께 바꿈
  @Transactional
  public void renameSubTeam(Long id, String name) {
    String value = normalize(name);
    lockTeams();
    SubRow sub = subTeam(id);
    if (sub.name().equals(value)) return;
    if (count("select count(*) from sub_team where team_id = ? and name = ?", sub.teamId(), value) > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이 팀에 이미 있는 소속 이름입니다.");
    }
    jdbcTemplate.update("update sub_team set name = ? where id = ?", value, id);
    jdbcTemplate.update("update member set sub_team = ? where team = ? and sub_team = ?", value, sub.teamName(), sub.name());
  }

  // 그 소속인 팀원이 있으면 지우지 않음
  @Transactional
  public void deleteSubTeam(Long id) {
    lockTeams();
    SubRow sub = subTeam(id);
    int members = count("select count(*) from member where team = ? and sub_team = ? and deleted_on is null", sub.teamName(), sub.name());
    if (members > 0) {
      throw new BusinessException(ErrorCode.INVALID_INPUT,
        "팀에 소속된 부서원 " + members + "명이 남아 있습니다.\n다른 팀으로 이동한 후 삭제해 주세요.");
    }
    // 퇴사 처리한 팀원에게 남은 소속 값은 비움
    jdbcTemplate.update("update member set sub_team = null where team = ? and sub_team = ?", sub.teamName(), sub.name());
    jdbcTemplate.update("delete from sub_team where id = ?", id);
  }

  @Transactional
  public void moveSubTeam(Long id, int index) {
    lockTeams();
    SubRow sub = subTeam(id);
    move(jdbcTemplate.queryForList("select id from sub_team where team_id = ? order by sort_order, id", Long.class, sub.teamId()),
      id, index, "update sub_team set sort_order = ? where id = ?");
  }

  private record SubRow(Long id, String name, Long teamId, String teamName) {
  }

  private Row team(Long id) {
    List<Row> rows = jdbcTemplate.query("select id, name from team where id = ?", (rs, i) -> new Row(rs.getLong(1), rs.getString(2)), id);
    if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND);
    return rows.get(0);
  }

  private SubRow subTeam(Long id) {
    List<SubRow> rows = jdbcTemplate.query("select s.id, s.name, t.id, t.name from sub_team s join team t on t.id = s.team_id where s.id = ?",
      (rs, i) -> new SubRow(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getString(4)), id);
    if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND);
    return rows.get(0);
  }

  // 두 관리자가 동시에 바꿔도 이름 중복·순서가 꼬이지 않게 팀 표 전체를 잠금 (팀은 몇 개뿐)
  private void lockTeams() {
    jdbcTemplate.queryForList("select id from team order by id for update", Long.class);
  }

  private int count(String sql, Object... args) {
    Integer value = jdbcTemplate.queryForObject(sql, Integer.class, args);
    return value == null ? 0 : value;
  }

  private static void addUsage(List<String> usages, String label, String unit, int count) {
    if (count > 0) usages.add(label + " " + count + unit);
  }

  private void move(List<Long> ids, Long id, int index, String updateSql) {
    List<Long> order = new ArrayList<>(ids);
    order.remove(id);
    order.add(Math.min(index, order.size()), id);
    for (int i = 0; i < order.size(); i++) jdbcTemplate.update(updateSql, i, order.get(i));
  }

  private void reorder(String selectSql, String updateSql) {
    List<Long> ids = jdbcTemplate.queryForList(selectSql, Long.class);
    for (int i = 0; i < ids.size(); i++) jdbcTemplate.update(updateSql, i, ids.get(i));
  }

  static String normalize(String name) {
    String value = name == null ? "" : name.trim();
    if (value.isEmpty() || value.length() > 50) {
      throw new BusinessException(ErrorCode.INVALID_INPUT, "이름은 1~50자로 적어 주세요.");
    }
    return value;
  }
}
