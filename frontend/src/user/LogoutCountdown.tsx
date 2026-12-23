import { Button, Group, Text, Tooltip } from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { extendSession } from "../api/auth";
import { showToast } from "../toast/toastStore";
import { formatClock, saveSession, useSessionClock } from "./sessionClock";
import { WARNING_SECONDS } from "./SessionExpiry";

const NOTICE_SECONDS = 60 * 60;

// 남은 시간 단계 (색은 index.css .logout-clock)
function clockLevel(seconds: number): "warning" | "notice" | undefined {
  if (seconds <= WARNING_SECONDS) return "warning";
  return seconds <= NOTICE_SECONDS ? "notice" : undefined;
}

// 상단 바의 자동 로그아웃까지 남은 시간과 연장 버튼
export function LogoutCountdown() {
  const clock = useSessionClock();
  const extend = useMutation({
    mutationFn: extendSession,
    onSuccess: saveSession,
    onError: () => showToast("로그인 유지 시간을 연장하지 못했습니다. 다시 시도해 주세요."),
  });
  if (!clock || clock.seconds === 0) return null;
  return (
    <Group gap={2} wrap="nowrap">
      <Tooltip label="자동 로그아웃까지 남은 시간">
        <Text className="logout-clock" data-level={clockLevel(clock.seconds)} role="timer" aria-label="자동 로그아웃까지 남은 시간" size="sm" lh="20px" fw={600}
          style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
          {formatClock(clock.seconds)}
        </Text>
      </Tooltip>
      {/* 로그인 후 최대 기간에 닿으면 더 연장할 수 없어 숨김 */}
      {clock.extendable && (
        <Button className="top-extend" size="sm" variant="subtle" color="gray" loading={extend.isPending} onClick={() => extend.mutate()}>연장하기</Button>
      )}
    </Group>
  );
}
