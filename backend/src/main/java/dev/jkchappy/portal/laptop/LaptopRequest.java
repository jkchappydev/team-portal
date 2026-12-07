package dev.jkchappy.portal.laptop;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LaptopRequest(@NotBlank @Size(max = 100) String name, @Size(max = 200) String memo) {
}
