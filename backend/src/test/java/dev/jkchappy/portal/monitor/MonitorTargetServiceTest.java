package dev.jkchappy.portal.monitor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.TestcontainersConfig;
import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.monitor.dto.MonitorTargetRequest;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfig.class, MonitorTargetService.class})
class MonitorTargetServiceTest {

  @Autowired private MonitorTargetService service;
  @Autowired private JdbcTemplate jdbc;

  // 시퀀스 사용 여부는 롤백되지 않으므로 테스트마다 처음 상태로 맞춤
  @BeforeEach
  void reset() {
    jdbc.execute("truncate monitor_target restart identity");
  }

  private List<String> names() {
    return service.findAll().stream().map(MonitorTarget::name).toList();
  }

  private Long id(String name) {
    return service.findAll().stream().filter(t -> t.name().equals(name)).findFirst().orElseThrow().id();
  }

  private void create(String server, String name, String target) {
    service.create(new MonitorTargetRequest(server, name, target));
  }

  @Test
  void createUpdateDelete_keepsOrderAndLogsChanges() {
    create(null, " 가 ", " https://a.example.com ");
    create("10.0.0.2", "나", "b.example.com:8080");
    Long id = id("가");
    service.update(id, new MonitorTargetRequest(" ", "가 수정", "https://new.example.com"));

    assertThat(service.findAll()).containsExactly(
      new MonitorTarget(id, null, MonitorTarget.Group.APP, "가 수정", "https://new.example.com"),
      new MonitorTarget(id("나"), "10.0.0.2", MonitorTarget.Group.APP, "나", "b.example.com:8080"));

    service.delete(id);
    assertThat(names()).containsExactly("나");
    assertThat(jdbc.queryForList("select action from change_log where table_name = 'monitor_target' and row_id = ? order by id",
      String.class, String.valueOf(id))).containsExactly("INSERT", "UPDATE", "DELETE");
  }

  // 다른 서버 항목이 사이에 있어도 기준 항목의 바로 앞·뒤로 옮김
  @Test
  void move_placesNextToTarget() {
    for (String name : List.of("가", "나", "다", "라")) create(null, name, "https://a.example.com");

    service.move(id("라"), id("나"), false);
    assertThat(names()).containsExactly("가", "라", "나", "다");
    service.move(id("가"), id("다"), true);
    assertThat(names()).containsExactly("라", "나", "다", "가");
    service.move(id("가"), id("가"), true);
    assertThat(names()).containsExactly("라", "나", "다", "가");
  }

  // 처음 한 번만 옮기고, 모두 지운 뒤에도 다시 넣지 않음
  @Test
  void importOnce_runsOnlyOnce() {
    List<MonitorTarget> targets = MonitorTarget.parse("app|가|https://a.example.com;10.0.0.2|app|나|h:1;db|디비|h:2");

    assertThat(service.importOnce(List.of())).isZero();
    assertThat(service.importOnce(targets)).isEqualTo(3);
    assertThat(service.findAll()).extracting(MonitorTarget::server).containsExactly(null, "10.0.0.2", null);
    assertThat(service.importOnce(targets)).isZero();
    service.findAll().forEach(target -> service.delete(target.id()));
    assertThat(service.importOnce(targets)).isZero();
    assertThat(names()).isEmpty();
  }

  @Test
  void invalidInput_isRejected() {
    for (String target : List.of("example.com", "https://", "https://잘못된 주소", "host:99999", "ftp://a.example.com")) {
      assertThatThrownBy(() -> create(null, "가", target)).as(target)
        .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT));
    }
    assertThatThrownBy(() -> service.delete(-1L))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    assertThatThrownBy(() -> service.update(-1L, new MonitorTargetRequest(null, "가", "h:1")))
      .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }
}
