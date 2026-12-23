package dev.jkchappy.portal.document.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;

// 협업 서버가 본문에서 찾은 일정(WBS) 문서 ID
public record ScheduleScanRequest(@NotNull List<Long> scheduleIds) {
}
