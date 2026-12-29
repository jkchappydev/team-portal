package dev.jkchappy.portal.monitor.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// server: 서버 이름 또는 IP (비우면 포털 서버), target: http(s)://주소 또는 host:port
public record MonitorTargetRequest(@Size(max = 100) String server, @NotBlank @Size(max = 100) String name,
  @NotBlank @Size(max = 300) String target) {
}
