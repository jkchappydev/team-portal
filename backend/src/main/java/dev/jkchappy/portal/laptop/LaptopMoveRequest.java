package dev.jkchappy.portal.laptop;

import jakarta.validation.constraints.Min;

public record LaptopMoveRequest(@Min(0) int index) {
}
