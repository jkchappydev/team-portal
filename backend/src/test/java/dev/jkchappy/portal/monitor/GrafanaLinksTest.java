package dev.jkchappy.portal.monitor;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class GrafanaLinksTest {

  // 형식이 맞는 항목만, 적은 순서대로
  @Test
  void parse_keepsValidEntriesInOrder() {
    GrafanaLinks links = new GrafanaLinks(" 업무서버 = http://grafana.example.com/d/a?x=1&y=2 ; 잘못된항목 ; 검색=ftp://x ; 백업=https://grafana.example.com/d/b");

    assertThat(links.all()).containsExactly(
      java.util.Map.entry("업무서버", "http://grafana.example.com/d/a?x=1&y=2"),
      java.util.Map.entry("백업", "https://grafana.example.com/d/b"));
    assertThat(new GrafanaLinks("").all()).isEmpty();
  }
}
