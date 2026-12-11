package dev.jkchappy.portal.audit.dto;

import java.util.List;

// 접근 기록 한 쪽 (page는 0부터)
public record AccessLogPage(List<AccessLogItem> items, int page, int totalPages, long totalCount) {}
