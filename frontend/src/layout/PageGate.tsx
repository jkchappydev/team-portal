import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, Loader, Stack, Text, VisuallyHidden } from "@mantine/core";
import { usePageLoad } from "./pageLoad";

// 화면 진입에 꼭 필요한 조회 (react-query 조회 결과를 그대로 넘김)
export interface RequiredQuery {
  data?: unknown;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  fetchStatus?: "fetching" | "paused" | "idle";
  refetch: () => unknown;
}

// 받은 값이 없고 지금 받는 중인지 (꺼 둔 조회 enabled: false는 기다리지 않음, 실패 뒤 다시 받는 중이면 다시 로딩)
function waiting(query: RequiredQuery): boolean {
  if (query.data !== undefined) return false;
  if (query.isPending) return query.fetchStatus !== "idle";
  return query.isError && query.isFetching;
}

function failed(query: RequiredQuery): boolean {
  return query.data === undefined && query.isError && !query.isFetching;
}

// 화면 진입 공통 로딩 (모든 메뉴 화면이 같은 정책)
// - 캐시가 없으면 실제 화면 대신 본문 가운데 로딩 표시 (받기 시작하고 --motion-loader-delay 뒤에 보여 빠른 응답에는 깜박이지 않음)
// - 필수 조회가 모두 오면 실제 데이터로 완성된 화면을 그리고, 그 커밋 직후(그리기 전) AppLayout에 알려 공통 등장 애니메이션 재생
// - 캐시가 있으면 처음부터 실제 화면 (등장은 AppLayout이 주소가 바뀔 때 그대로 재생)
// - 한 번 보여 준 뒤에는 다시 가리지 않음: 백그라운드 갱신·주 바꾸기 등 이후 조회는 화면 안 표시(자리 표시·레이아웃 전환)가 맡음
// - 필수 조회 실패: 무한 로딩 대신 안내와 다시 시도
// - 부가 데이터(칸 하나에만 쓰는 조회)는 넘기지 않아 전체 표시를 늦추지 않음
export function PageGate({ queries, errorMessage = "화면 정보를 불러오지 못했습니다.", children }: {
  queries: RequiredQuery[];
  errorMessage?: string;
  children: ReactNode;
}) {
  const { hold, reveal, path: pathname } = usePageLoad();
  const loading = queries.some(waiting);
  const error = !loading && queries.some(failed);
  const ready = !loading && !error;
  // 이 주소에서 실제 내용을 한 번이라도 보여 줬는지 (이후에는 계속 내용)
  // 같은 화면 부품이 다른 주소로 이어 쓰일 때(다른 페이지 열기 등)는 새 주소 기준으로 다시 판단
  const [shownPath, setShownPath] = useState<string | null>(ready ? pathname : null);
  if (ready && shownPath !== pathname) setShownPath(pathname);
  const shown = ready || shownPath === pathname;
  const releaseRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (!shown) {
      // 기다리는 동안 AppLayout이 빈 화면·로딩 표시에 등장 애니메이션을 재생하지 않게 붙잡아 둠
      if (!releaseRef.current) releaseRef.current = hold();
      return;
    }
    // 기다리다가 처음 내용을 그린 커밋: 붙잡은 것을 풀고 완성된 화면으로 등장
    if (releaseRef.current) {
      releaseRef.current();
      releaseRef.current = null;
      reveal();
    }
  }, [shown, hold, reveal]);
  // 기다리는 중에 다른 화면으로 옮기면 붙잡은 것만 풂 (등장은 새 화면이 맡음)
  useLayoutEffect(() => () => {
    releaseRef.current?.();
    releaseRef.current = null;
  }, []);

  if (shown) return <>{children}</>;
  if (error) {
    return (
      <Stack className="page-loading" align="center" justify="center" gap="sm" role="alert">
        <Text size="sm" c="dimmed">{errorMessage}</Text>
        <Button variant="default" size="sm"
          onClick={() => queries.filter(failed).forEach((query) => void query.refetch())}>다시 시도</Button>
      </Stack>
    );
  }
  return <PageLoading />;
}

// 공통 로딩 표시 (PageGate가 쓰고, 진입 뒤 화면 전체를 다시 받아야 하는 화면도 같은 모양으로 씀)
export function PageLoading() {
  return (
    <div className="page-loading page-loading-spinner" role="status" aria-live="polite">
      <Loader size="sm" />
      <VisuallyHidden>불러오는 중입니다.</VisuallyHidden>
    </div>
  );
}
