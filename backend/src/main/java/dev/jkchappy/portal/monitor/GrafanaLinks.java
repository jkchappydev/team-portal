package dev.jkchappy.portal.monitor;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

// 서버별 Grafana 상세 대시보드 주소 (서버 이름 괄호 안의 이름 기준, 주소는 저장소가 아니라 서버 설정에만 둠)
@Component
public class GrafanaLinks {

  private final Map<String, String> links;

  public GrafanaLinks(@Value("${app.monitor.grafana-links:}") String value) {
    this.links = parse(value);
  }

  // "이름=http://주소"를 ; 으로 나열, 형식이 맞지 않는 항목은 건너뜀
  static Map<String, String> parse(String value) {
    Map<String, String> result = new LinkedHashMap<>();
    for (String item : value.split(";")) {
      String trimmed = item.trim();
      int eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      String url = trimmed.substring(eq + 1).trim();
      if (url.startsWith("http://") || url.startsWith("https://")) {
        result.put(trimmed.substring(0, eq).trim(), url);
      }
    }
    return Collections.unmodifiableMap(result);
  }

  public Map<String, String> all() {
    return links;
  }
}
