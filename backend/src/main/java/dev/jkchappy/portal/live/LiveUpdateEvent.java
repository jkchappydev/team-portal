package dev.jkchappy.portal.live;

// 화면이 다시 불러와야 할 데이터가 바뀌었음을 알리는 이벤트 (topic: 바뀐 데이터 종류, target: 바뀐 대상 번호, 대상을 나누지 않으면 topic과 같은 값)
public record LiveUpdateEvent(String topic, String target) {

  public static final String WORK_STATUS = "work-status";
  public static final String WBS = "wbs";

  public LiveUpdateEvent(String topic) {
    this(topic, topic);
  }

  // 그 WBS를 보고 있는 화면만 다시 불러오게 문서 번호를 함께 보냄
  public static LiveUpdateEvent wbs(Long documentId) {
    return new LiveUpdateEvent(WBS, String.valueOf(documentId));
  }
}
