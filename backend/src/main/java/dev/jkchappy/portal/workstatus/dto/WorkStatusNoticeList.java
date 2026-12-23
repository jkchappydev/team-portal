package dev.jkchappy.portal.workstatus.dto;

import java.util.List;

// 근무 상황 변경 알림 목록
public record WorkStatusNoticeList(List<WorkStatusNoticeResponse> items) {
}
