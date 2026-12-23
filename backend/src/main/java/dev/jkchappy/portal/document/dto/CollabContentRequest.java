package dev.jkchappy.portal.document.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;

// 협업 서버가 전달하는 문서 본문 (state는 Base64)
// mentionedMemberIds: 본문에서 @로 언급된 팀원 ID (null이면 언급 정보를 보내지 않는 협업 서버라 기존 언급 유지)
// scheduleIds: 본문의 일정 블록이 가리키는 일정 ID (null이면 일정 정보를 보내지 않는 협업 서버)
// blockChanges, removedBlockIds: 지난 저장 이후 바뀐 블록과 지운 블록 (null이면 블록 수정 기록 없음)
public record CollabContentRequest(@NotNull String state, @NotNull String plainText, Long updatedBy,
  List<Long> mentionedMemberIds, List<BlockChangeRequest> blockChanges, List<String> removedBlockIds,
  List<Long> scheduleIds) {
}
