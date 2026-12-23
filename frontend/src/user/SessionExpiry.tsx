import { useEffect } from "react";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { extendSession, getSession, logout } from "../api/auth";
import { formatClock, isSessionExpired, saveSession, useSessionClock } from "./sessionClock";

// 만료 전 이 시간부터 연장 안내 창 표시
export const WARNING_SECONDS = 10 * 60;
const RETRY_MS = 30_000;

// 로그인 유지 시간을 지켜보다가 만료 10분 전에 연장 안내, 만료되면 onExpire 실행
export function SessionExpiry({ onExpire }: { onExpire: () => void }) {
  // 저장된 값은 이전 로그인의 것일 수 있어 서버에서 받은 뒤부터 사용
  const { isSuccess: ready } = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => {
      const session = await getSession();
      saveSession(session);
      return session;
    },
    refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.error ? RETRY_MS : false),
  });
  const clock = useSessionClock();
  const extend = useMutation({ mutationFn: extendSession, onSuccess: saveSession });
  const leave = useMutation({ mutationFn: logout });

  useEffect(() => {
    // 다른 탭에서 방금 연장했을 수 있어 저장된 값을 다시 확인
    if (ready && clock?.seconds === 0 && isSessionExpired()) onExpire();
  }, [ready, clock, onExpire]);

  const opened = ready && clock !== null && clock.seconds > 0 && clock.seconds <= WARNING_SECONDS;
  const extendable = clock?.extendable ?? false;
  return (
    <Modal opened={opened} onClose={() => {}} title="자동 로그아웃 안내" centered size="sm" zIndex={1000}
      withCloseButton={false} closeOnClickOutside={false} closeOnEscape={false}>
      <Stack gap="md">
        <Text size="sm" style={{ wordBreak: "keep-all" }}>
          {extendable
            ? "로그인 유지 시간이 곧 만료됩니다. 계속 사용하려면 연장해 주세요."
            : "최대 로그인 기간이 곧 만료되어 연장할 수 없습니다. 작업 내용을 저장한 후 다시 로그인해 주세요."}
        </Text>
        <Text ta="center" fz={28} fw={700} style={{ fontVariantNumeric: "tabular-nums" }}>{formatClock(clock?.seconds ?? 0)}</Text>
        {(extend.isError || leave.isError) && (
          <Alert color="red" variant="light">요청을 처리하지 못했습니다. 다시 시도해 주세요.</Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" loading={leave.isPending} disabled={extend.isPending} onClick={() => leave.mutate()}>로그아웃</Button>
          {/* 입력 중에 창이 떠도 Enter로 로그아웃되지 않도록 연장 버튼에 초점 */}
          {extendable && (
            <Button data-autofocus loading={extend.isPending} disabled={leave.isPending} onClick={() => extend.mutate()}>연장하기</Button>
          )}
        </Group>
      </Stack>
    </Modal>
  );
}
