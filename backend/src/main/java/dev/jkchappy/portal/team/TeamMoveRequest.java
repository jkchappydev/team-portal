package dev.jkchappy.portal.team;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

// 같은 단계(팀끼리, 한 팀의 소속끼리)에서 옮길 자리 (0 = 맨 위)
public record TeamMoveRequest(@NotNull @Min(0) Integer index) {
}
