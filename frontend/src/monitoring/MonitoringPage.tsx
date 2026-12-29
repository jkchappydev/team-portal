import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Anchor, Group, Paper, Stack, Text, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { getGrafanaLinks, getServiceStatus, SERVICES_KEY } from "../api/monitor";
import type { ServiceCheckDto } from "../api/monitor";
import { ServerOverview, ServerPicker, splitServerName, useServerSelection } from "../home/ServerMonitor";
import { useCurrentUser } from "../user/currentUser";
import { ApplicationSection, belongsTo } from "./ApplicationSection";
import { ServerHistory } from "./ServerHistory";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { PageGate } from "../layout/PageGate";

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Paper withBorder radius="md" p="md" component="section" aria-label={title}>
      <Group justify="space-between" align="baseline" mb="sm">
        <Title order={5}>{title}</Title>
        {action}
      </Group>
      {children}
    </Paper>
  );
}

// 백엔드는 확인이 끝나고 30초 뒤 다시 확인함 (확인에 걸리는 시간을 감안해 2초 여유)
const CHECK_INTERVAL_MS = 30_000;
const SETTLE_MS = 2_000;

// 다음 확인 결과를 읽어 올 시각
export function nextRefreshAt(checkedAt: string): number {
  return Date.parse(checkedAt) + CHECK_INTERVAL_MS + SETTLE_MS;
}

// 1초마다 바뀌는 현재 시각 (남은 초 표시용)
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// 모니터링 상세: 서버 기본 정보(계기판), 사용 기록 그래프, 서버에서 도는 애플리케이션이 정상인지
// 애플리케이션은 백엔드가 30초마다 확인한 결과를 다음 확인이 끝날 즈음 다시 읽음 (아직 그대로면 2초 뒤 다시)
export function MonitoringPage() {
  const { user } = useCurrentUser();
  const servicesQuery = useQuery({
    queryKey: SERVICES_KEY,
    queryFn: getServiceStatus,
    refetchInterval: (query) => {
      const checkedAt = query.state.data?.checkedAt;
      return checkedAt ? Math.max(2_000, nextRefreshAt(checkedAt) - Date.now()) : 3_000;
    },
  });
  const { data, isError } = servicesQuery;
  const now = useNow();
  const secondsLeft = data?.checkedAt ? Math.ceil((nextRefreshAt(data.checkedAt) - now) / 1_000) : null;
  const pending = data !== undefined && data.checkedAt === null;
  // 기본 정보에서 고른 서버의 애플리케이션만 보여 줌
  const selection = useServerSelection();
  const current = selection.current;
  const mine = (check: ServiceCheckDto) => current !== undefined && belongsTo(check, current.serverName, selection.isPortalServer);
  const apps = data?.apps.filter(mine) ?? [];
  // 고른 서버의 Grafana 상세 대시보드 (등록된 서버만)
  const { data: grafanaLinks } = useQuery({ queryKey: ["monitor", "grafana-links"], queryFn: getGrafanaLinks, staleTime: 10 * 60_000 });
  const grafana = current ? grafanaLinks?.[splitServerName(current.serverName).title] ?? null : null;

  return (
    // 화면 진입 필수 데이터: 서버 목록(서버 고르기·기본 정보)과 애플리케이션 상태 (받기 전 공통 로딩 표시, layout/PageGate)
    // 사용 기록 그래프·Grafana 주소는 부가 데이터라 기다리지 않음
    <PageGate queries={[selection.query, servicesQuery]} errorMessage="모니터링 정보를 불러오지 못했습니다.">
    <Stack maw={PAGE_MAX_WIDTH} gap="md">
      <PageHeader>
        <PageTitle>모니터링</PageTitle>
        {secondsLeft !== null && (
          <Text size="xs" c="dimmed" aria-live="off">{secondsLeft > 0 ? `${secondsLeft}초 후 새로고침` : "새로고침 중"}</Text>
        )}
      </PageHeader>
      {/* 서버 고르기는 기본 정보·사용 기록·애플리케이션 전체에 적용되므로 칸 바깥 위에 둠 */}
      <ServerPicker selection={selection} />
      <Section title="기본 정보" action={grafana && (
        <Anchor href={grafana} target="_blank" rel="noopener noreferrer" size="sm">Grafana에서 자세히 보기</Anchor>
      )}>
        <ServerOverview selection={selection} picker="none" />
      </Section>
      {/* 고른 서버의 CPU·메모리·네트워크 사용 기록 그래프 */}
      {current && <ServerHistory server={current} />}
      {isError && <Text size="sm" c="red">애플리케이션 상태를 불러오지 못했습니다.</Text>}
      {pending && <Text size="sm" c="dimmed">애플리케이션 상태를 확인하는 중입니다.</Text>}
      {data?.checkedAt && (
        <ApplicationSection apps={apps} servers={selection.list} current={current} canManage={!!user?.developer}
          renderSection={(action, children) => <Section title="애플리케이션" action={action}>{children}</Section>} />
      )}
    </Stack>
    </PageGate>
  );
}
