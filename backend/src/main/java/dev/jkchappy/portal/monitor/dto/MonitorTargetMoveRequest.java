package dev.jkchappy.portal.monitor.dto;

import jakarta.validation.constraints.NotNull;

// 화면에는 고른 서버의 것만 보이므로 몇 번째인지 대신 기준 항목의 앞·뒤로 받음
public record MonitorTargetMoveRequest(@NotNull Long targetId, boolean after) {
}
