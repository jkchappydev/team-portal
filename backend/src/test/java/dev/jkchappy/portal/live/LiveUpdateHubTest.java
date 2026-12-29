package dev.jkchappy.portal.live;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

class LiveUpdateHubTest {

  // 보낸 내용을 모아 두는 연결 (처음 보내는 connected 신호는 제외)
  private static class RecordingEmitter extends SseEmitter {

    final List<String> sent = new CopyOnWriteArrayList<>();

    @Override
    public void send(SseEventBuilder builder) throws IOException {
      String text = builder.build().stream().map(ResponseBodyEmitter.DataWithMediaType::getData).map(String::valueOf)
        .collect(Collectors.joining());
      if (!text.contains("connected")) sent.add(text);
    }
  }

  private static LiveUpdateHub hub() {
    return new LiveUpdateHub(Runnable::run, Duration.ZERO);
  }

  @Test
  void subscribe_addsSubscriber() {
    LiveUpdateHub hub = hub();

    hub.subscribe();
    hub.subscribe();

    assertThat(hub.subscriberCount()).isEqualTo(2);
  }

  @Test
  void onChange_closedConnection_isRemoved() {
    LiveUpdateHub hub = hub();
    SseEmitter closed = hub.subscribe();
    hub.subscribe();
    closed.complete();

    hub.onChange(new LiveUpdateEvent(LiveUpdateEvent.WORK_STATUS));

    assertThat(hub.subscriberCount()).isEqualTo(1);
  }

  // 화면이 자기 문서의 알림만 골라 받을 수 있도록 문서 번호를 보냄
  @Test
  void onChange_wbs_sendsDocumentIdToEveryConnection() {
    LiveUpdateHub hub = hub();
    RecordingEmitter first = new RecordingEmitter();
    RecordingEmitter second = new RecordingEmitter();
    hub.subscribe(first);
    hub.subscribe(second);

    hub.onChange(LiveUpdateEvent.wbs(7L));
    hub.onChange(LiveUpdateEvent.wbs(7L));

    // 두 번째 알림에도 줄바꿈이 쌓이지 않고 같은 내용
    assertThat(first.sent).hasSize(2).containsOnly("event:wbs\ndata:7\n\n");
    assertThat(second.sent).isEqualTo(first.sent);
  }

  // 전송 전에 겹친 같은 알림은 한 번만, 다른 문서의 알림은 순서대로 모두 보냄
  @Test
  void onChange_sameEventsBeforeSending_areMerged() {
    List<Runnable> queued = new ArrayList<>();
    LiveUpdateHub hub = new LiveUpdateHub(queued::add, Duration.ZERO);
    RecordingEmitter emitter = new RecordingEmitter();
    hub.subscribe(emitter);

    hub.onChange(LiveUpdateEvent.wbs(1L));
    hub.onChange(LiveUpdateEvent.wbs(2L));
    hub.onChange(LiveUpdateEvent.wbs(1L));

    assertThat(emitter.sent).isEmpty();
    assertThat(queued).hasSize(1);
    queued.get(0).run();
    assertThat(emitter.sent).containsExactly("event:wbs\ndata:1\n\n", "event:wbs\ndata:2\n\n");
  }

  // 응답을 받지 않는 연결이 있어도 저장 요청과 다른 연결은 기다리지 않음
  @Test
  @Timeout(10)
  void onChange_blockedConnection_doesNotDelayOthers() throws Exception {
    CountDownLatch release = new CountDownLatch(1);
    CountDownLatch received = new CountDownLatch(1);
    try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
      LiveUpdateHub hub = new LiveUpdateHub(executor, Duration.ZERO);
      hub.subscribe(new RecordingEmitter() {
        @Override
        public void send(SseEventBuilder builder) throws IOException {
          int before = sent.size();
          super.send(builder);
          if (sent.size() == before) return;
          try {
            release.await();
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
        }
      });
      hub.subscribe(new RecordingEmitter() {
        @Override
        public void send(SseEventBuilder builder) throws IOException {
          super.send(builder);
          if (!sent.isEmpty()) received.countDown();
        }
      });
      try {
        hub.onChange(LiveUpdateEvent.wbs(1L));

        assertThat(received.await(5, TimeUnit.SECONDS)).isTrue();
      } finally {
        release.countDown();
      }
    }
  }

  @Test
  void heartbeat_sendsPingAndRemovesClosedConnection() {
    LiveUpdateHub hub = hub();
    RecordingEmitter open = new RecordingEmitter();
    hub.subscribe(open);
    hub.subscribe().complete();

    hub.heartbeat();

    assertThat(open.sent).containsExactly(":ping\n\n");
    assertThat(hub.subscriberCount()).isEqualTo(1);
  }
}
