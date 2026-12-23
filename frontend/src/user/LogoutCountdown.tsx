import { Box, Text, Tooltip } from "@mantine/core";
import { formatClock, useSessionClock } from "./sessionClock";
import { WARNING_SECONDS } from "./SessionExpiry";

// 상단 바의 자동 로그아웃까지 남은 시간
export function LogoutCountdown() {
  const clock = useSessionClock();
  if (!clock || clock.seconds === 0) return null;
  const warning = clock.seconds <= WARNING_SECONDS;
  return (
    <Tooltip label="자동 로그아웃까지 남은 시간">
      <Text size="xs" lh="20px" px={6} c={warning ? "red" : "dimmed"} fw={warning ? 600 : undefined}
        style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
        <Box component="span" visibleFrom="lg">자동 로그아웃 </Box>{formatClock(clock.seconds)}
      </Text>
    </Tooltip>
  );
}
