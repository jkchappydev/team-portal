package dev.jkchappy.portal.document.dto;

// 협업 서버가 보내는 블록 하나의 마지막 수정 (changedAt: epoch ms)
public record BlockChangeRequest(String id, long changedAt, Long changedBy) {
}
