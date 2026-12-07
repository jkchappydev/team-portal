package dev.jkchappy.portal.team;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record TeamNameRequest(@NotBlank @Size(max = 50) String name) {
}
