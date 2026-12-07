package dev.jkchappy.portal.member;

import java.util.List;
import java.util.Map;

// 팀 목록과 팀별 소속(하위 팀) 목록을 읽는 곳 (운영은 DB, 테스트는 메모리)
public interface TeamCatalog {

  // 순서대로
  List<String> teams();

  // 팀 목록 순서대로, 소속이 없는 팀은 빈 목록
  Map<String, List<String>> subTeams();
}
