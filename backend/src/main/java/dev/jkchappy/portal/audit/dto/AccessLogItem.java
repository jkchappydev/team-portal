package dev.jkchappy.portal.audit.dto;

import dev.jkchappy.portal.audit.AccessEvent;
import java.time.Instant;

// 접근 기록 한 줄 (팀원 이름·링크 제목은 조회 시점 값, 지워졌으면 null)
public record AccessLogItem(
  Long id,
  AccessEvent event,
  Long memberId,
  String memberName,
  String email,
  String target,
  String targetLabel,
  String detail,
  String ip,
  String forwardedFor,
  String userAgent,
  Instant createdAt
) {}
