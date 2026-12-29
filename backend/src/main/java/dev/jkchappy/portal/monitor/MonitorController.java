package dev.jkchappy.portal.monitor;

import dev.jkchappy.portal.account.AccountService;
import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.member.CurrentUser;
import dev.jkchappy.portal.monitor.dto.MonitorTargetMoveRequest;
import dev.jkchappy.portal.monitor.dto.MonitorTargetRequest;
import dev.jkchappy.portal.monitor.dto.ServerHistoryResponse;
import dev.jkchappy.portal.monitor.dto.ServerStatusResponse;
import dev.jkchappy.portal.monitor.dto.ServiceStatusResponse;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/monitor")
@RequiredArgsConstructor
public class MonitorController {

  private final ServerStatusStream serverStatusStream;
  private final ServiceCheckService serviceCheckService;
  private final MetricHistoryService metricHistoryService;
  private final GrafanaLinks grafanaLinks;
  private final MonitorTargetService targetService;
  private final AccountService accountService;

  // 서버별 Grafana 상세 대시보드 주소 (설정한 서버만)
  @GetMapping("/grafana-links")
  public ApiResponse<Map<String, String>> grafanaLinks() {
    return ApiResponse.ok(grafanaLinks.all());
  }

  // 포털 서버를 맨 앞에, 그 뒤로 설정한 다른 운영 서버들의 자원
  @GetMapping("/servers")
  public ApiResponse<List<ServerStatusResponse>> servers() {
    return ApiResponse.ok(serverStatusStream.snapshot());
  }

  // 같은 목록을 2초마다 받는 실시간 연결 (계기판 화면용)
  @GetMapping(value = "/servers/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public SseEmitter serversStream(HttpServletResponse response) {
    // nginx(포털 내부·운영 앞단 모두)가 값을 모아 두지 않고 바로 넘기도록 지정
    response.setHeader("X-Accel-Buffering", "no");
    return serverStatusStream.subscribe();
  }

  // 애플리케이션·DB 동작 상태 (30초마다 확인한 마지막 결과)
  @GetMapping("/services")
  public ApiResponse<ServiceStatusResponse> services() {
    return ApiResponse.ok(serviceCheckService.status());
  }

  // 확인할 애플리케이션 목록 변경은 개발자만, 바꾼 뒤 상태 목록을 돌려줌
  @PostMapping("/targets")
  public ApiResponse<ServiceStatusResponse> createTarget(@Valid @RequestBody MonitorTargetRequest request, @CurrentUser Long userId) {
    accountService.requireDeveloper(userId);
    targetService.create(request);
    return ApiResponse.ok(serviceCheckService.applyTargetChange());
  }

  @PutMapping("/targets/{id}")
  public ApiResponse<ServiceStatusResponse> updateTarget(@PathVariable Long id, @Valid @RequestBody MonitorTargetRequest request,
    @CurrentUser Long userId) {
    accountService.requireDeveloper(userId);
    targetService.update(id, request);
    return ApiResponse.ok(serviceCheckService.applyTargetChange());
  }

  @DeleteMapping("/targets/{id}")
  public ApiResponse<ServiceStatusResponse> deleteTarget(@PathVariable Long id, @CurrentUser Long userId) {
    accountService.requireDeveloper(userId);
    targetService.delete(id);
    return ApiResponse.ok(serviceCheckService.applyTargetChange());
  }

  @PatchMapping("/targets/{id}/position")
  public ApiResponse<ServiceStatusResponse> moveTarget(@PathVariable Long id, @Valid @RequestBody MonitorTargetMoveRequest request,
    @CurrentUser Long userId) {
    accountService.requireDeveloper(userId);
    targetService.move(id, request.targetId(), request.after());
    return ApiResponse.ok(serviceCheckService.applyTargetChange());
  }

  // 서버 하나의 CPU·메모리·네트워크 사용 기록 (range: 1h, 6h, 24h, 7d)
  @GetMapping("/history")
  public ApiResponse<ServerHistoryResponse> history(@RequestParam String server,
    @RequestParam(defaultValue = "1h") String range) {
    return ApiResponse.ok(metricHistoryService.history(server, MetricHistoryService.Range.of(range)));
  }
}
