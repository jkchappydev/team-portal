package dev.jkchappy.portal.live;

import java.io.IOException;
import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

// 열려 있는 화면들에 데이터 변경을 실시간(SSE)으로 알림
// 저장 요청은 연결별 대기 목록에 넣기만 하고, 전송은 연결마다 별도 스레드에서 처리 (느린 연결이 저장이나 다른 연결을 막지 않게)
@Slf4j
@Component
public class LiveUpdateHub {

  // 연결 하나의 최대 유지 시간 (끊기면 브라우저 EventSource가 자동 재연결)
  static final long TIMEOUT_MS = 30 * 60 * 1000L;
  // 이 시간 안에 겹친 같은 알림은 한 번만 보냄 (작업 추가처럼 저장이 이어질 때 화면이 여러 번 조회하지 않게)
  private static final Duration MERGE_WINDOW = Duration.ofMillis(150);
  // 연결 유지용 빈 신호
  private static final LiveUpdateEvent PING = new LiveUpdateEvent("ping");

  private final Map<SseEmitter, Outbox> outboxes = new ConcurrentHashMap<>();
  private final Executor executor;
  private final Duration mergeWindow;

  @Autowired
  public LiveUpdateHub() {
    this(Executors.newVirtualThreadPerTaskExecutor(), MERGE_WINDOW);
  }

  LiveUpdateHub(Executor executor, Duration mergeWindow) {
    this.executor = executor;
    this.mergeWindow = mergeWindow;
  }

  public SseEmitter subscribe() {
    return subscribe(new SseEmitter(TIMEOUT_MS));
  }

  SseEmitter subscribe(SseEmitter emitter) {
    outboxes.put(emitter, new Outbox(emitter));
    emitter.onCompletion(() -> outboxes.remove(emitter));
    emitter.onTimeout(() -> {
      outboxes.remove(emitter);
      emitter.complete();
    });
    emitter.onError(error -> outboxes.remove(emitter));
    // 연결 직후 한 번 보내 프록시가 응답 헤더를 바로 넘기게 함
    send(emitter, SseEmitter.event().comment("connected"));
    return emitter;
  }

  // 저장이 확정된 뒤에만 알려 다른 화면이 옛 데이터를 다시 읽지 않게 함
  @TransactionalEventListener(fallbackExecution = true)
  public void onChange(LiveUpdateEvent event) {
    outboxes.values().forEach(outbox -> outbox.add(event));
  }

  // 프록시 유휴 시간 초과(기본 60초)로 끊기지 않도록 주기적으로 빈 신호 전송
  @Scheduled(fixedRate = 25_000)
  public void heartbeat() {
    outboxes.values().forEach(outbox -> outbox.add(PING));
  }

  int subscriberCount() {
    return outboxes.size();
  }

  // 이벤트는 연결마다 새로 만듦 (같은 이벤트를 다시 보내면 끝 줄바꿈이 보낼 때마다 쌓임)
  private static SseEmitter.SseEventBuilder toSse(LiveUpdateEvent event) {
    return event == PING ? SseEmitter.event().comment("ping")
      : SseEmitter.event().name(event.topic()).data(event.target());
  }

  // 이미 닫힌 연결은 목록에서 빼고 무시
  private boolean send(SseEmitter emitter, SseEmitter.SseEventBuilder event) {
    try {
      emitter.send(event);
      return true;
    } catch (IOException | IllegalStateException e) {
      outboxes.remove(emitter);
      log.debug("실시간 알림 연결 정리: {}", e.getMessage());
      return false;
    }
  }

  // 연결 하나의 대기 목록: 같은 알림은 하나로 합쳐지고, 한 번에 한 스레드만 보내 순서를 지킴
  private final class Outbox {

    private final SseEmitter emitter;
    private final Set<LiveUpdateEvent> pending = new LinkedHashSet<>();
    private boolean sending;

    private Outbox(SseEmitter emitter) {
      this.emitter = emitter;
    }

    private void add(LiveUpdateEvent event) {
      synchronized (pending) {
        pending.add(event);
        if (sending) return;
        sending = true;
      }
      executor.execute(this::drain);
    }

    private void drain() {
      List<LiveUpdateEvent> batch;
      while (!(batch = nextBatch()).isEmpty()) {
        for (LiveUpdateEvent event : batch) {
          // 닫힌 연결이면 전송 중 상태로 두어 더 보내지 않음
          if (!send(emitter, toSse(event))) return;
        }
      }
    }

    // 겹치는 알림이 모이도록 잠시 기다린 뒤 꺼냄, 없으면 전송을 마침
    private List<LiveUpdateEvent> nextBatch() {
      try {
        Thread.sleep(mergeWindow);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
      synchronized (pending) {
        List<LiveUpdateEvent> batch = List.copyOf(pending);
        pending.clear();
        sending = !batch.isEmpty();
        return batch;
      }
    }
  }
}
