import { useState } from "react";
import { useDebouncedValue, useMediaQuery } from "@mantine/hooks";
import { Alert, Badge, Box, Group, Pagination, Paper, Select, Stack, Table, Text, TextInput } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ACCESS_LOGS_KEY, searchAccessLogs } from "../api/accessLogs";
import type { AccessEvent, AccessLogDto } from "../api/accessLogs";
import { listMembers } from "../api/members";
import { useCurrentUser } from "../user/currentUser";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { PageGate } from "../layout/PageGate";
import { actorLabel, browserLabel, detailLabel, EVENT_LABELS, eventLabel, formatDateTime, isWarning, targetLabel } from "./accessLogFormat";

const PERIODS = [
  { value: "1", label: "오늘" },
  { value: "7", label: "최근 7일" },
  { value: "30", label: "최근 30일" },
  { value: "365", label: "최근 1년" },
];

// 종류 고르기: 전체 · 주의 기록(차단·실패·한도 초과·거부된 조회) · 종류별
const WARNING = "WARNING";
const EVENT_OPTIONS = [
  { value: "", label: "전체" },
  { value: WARNING, label: "주의 기록" },
  ...(Object.entries(EVENT_LABELS) as [AccessEvent, string][]).map(([value, label]) => ({ value, label })),
];

// 관리자 접근 기록: 로그인·로그아웃·링크 계정 정보 조회를 최신순으로 (1년 보관)
export function AccessLogsPage() {
  const { user } = useCurrentUser();
  const admin = !!user?.admin;
  const [days, setDays] = useState("7");
  const [eventFilter, setEventFilter] = useState("");
  const [memberId, setMemberId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword] = useDebouncedValue(keyword, 300);
  const [page, setPage] = useState(0);
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;

  const search = {
    days: Number(days),
    event: eventFilter && eventFilter !== WARNING ? eventFilter as AccessEvent : null,
    warningOnly: eventFilter === WARNING,
    memberId: memberId === null ? null : Number(memberId),
    keyword: debouncedKeyword,
    page,
  };
  const logsQuery = useQuery({
    queryKey: [...ACCESS_LOGS_KEY, search],
    queryFn: () => searchAccessLogs(search),
    enabled: admin,
    // 쪽·조건을 바꾸는 동안 이전 목록을 남겨 화면이 비지 않게
    placeholderData: keepPreviousData,
  });
  const { data, error, isFetching } = logsQuery;
  const { data: members = [] } = useQuery({ queryKey: ["members", true], queryFn: () => listMembers(true), enabled: admin });

  // 조건을 바꾸면 첫 쪽부터
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(0); };

  if (!admin) {
    return (
      <Stack maw={PAGE_MAX_WIDTH} gap="xl">
        <PageHeader><PageTitle>접근 기록</PageTitle></PageHeader>
        <Alert color="gray">관리자만 조회할 수 있습니다.</Alert>
      </Stack>
    );
  }

  const logs = data?.items ?? [];
  return (
    // 화면 진입 필수 데이터: 첫 쪽 접근 기록 (받기 전 공통 로딩 표시, 쪽·조건을 바꿀 때는 앞 목록을 둔 채 받음, layout/PageGate)
    // 팀원 고르기 목록은 부가 데이터라 기다리지 않음
    <PageGate queries={[logsQuery]} errorMessage="접근 기록을 불러오지 못했습니다.">
    <Stack maw={PAGE_MAX_WIDTH} gap="xl">
      <PageHeader>
        <PageTitle>접근 기록</PageTitle>
        <Text size="xs" c="dimmed">로그인·로그아웃·링크 계정 정보 조회·세션 차단 기록, 1년 보관</Text>
      </PageHeader>

      <Stack gap="sm">
        <Group gap="xs" align="flex-end" wrap="wrap">
          <Select label="기간" w={mobile ? "calc(50% - 5px)" : 130} data={PERIODS} value={days} allowDeselect={false}
            onChange={change((value: string | null) => setDays(value ?? "7"))} />
          <Select label="종류" w={mobile ? "calc(50% - 5px)" : 170} data={EVENT_OPTIONS} value={eventFilter} allowDeselect={false}
            onChange={change((value: string | null) => setEventFilter(value ?? ""))} />
          <Select label="팀원" placeholder="전체" w={mobile ? "100%" : 170} searchable clearable
            data={members.map((member) => ({ value: String(member.id), label: member.name }))} value={memberId}
            onChange={change(setMemberId)} nothingFoundMessage="일치하는 팀원이 없습니다." />
          <TextInput label="이메일·IP" placeholder="검색어" w={mobile ? "100%" : 220} value={keyword}
            onChange={(event) => { setKeyword(event.currentTarget.value); setPage(0); }} />
          {data && <Text size="sm" c="dimmed" ml="auto" style={{ fontVariantNumeric: "tabular-nums" }}>총 {data.totalCount.toLocaleString()}건</Text>}
        </Group>

        {error && <Alert color="red">접근 기록을 불러오지 못했습니다.</Alert>}

        {mobile ? (
          // 좁은 화면: 기록마다 시각·종류 한 줄, 아래로 사용자·대상·IP·브라우저
          <Paper withBorder radius="md" component="ul" m={0} p={0} style={{ listStyle: "none", overflow: "hidden", opacity: isFetching ? 0.6 : 1 }}
            aria-label="접근 기록">
            {data && logs.length === 0 && <Text component="li" size="sm" c="dimmed" ta="center" py="lg">조건에 맞는 접근 기록이 없습니다.</Text>}
            {logs.map((log) => (
              <Box component="li" key={log.id} px={16} py={12} className="access-log-item">
                <Group justify="space-between" wrap="nowrap" gap={8}>
                  <EventBadge log={log} />
                  <Text size="xs" c="dimmed" style={{ fontVariantNumeric: "tabular-nums" }}>{formatDateTime(log.createdAt)}</Text>
                </Group>
                <Text size="sm" mt={6}>{actorLabel(log) === "-" ? "사용자 정보 없음" : actorLabel(log)}{log.memberName && log.email ? <Text span size="xs" c="dimmed">{` ${log.email}`}</Text> : null}</Text>
                <Text size="xs" c="dimmed" mt={2}>
                  {[log.target && targetLabel(log), detailLabel(log) || null, log.ip, browserLabel(log.userAgent)]
                    .filter(Boolean).join(" · ")}
                </Text>
              </Box>
            ))}
          </Paper>
        ) : (
          <Paper withBorder radius="md" px="md" py="xs" style={{ opacity: isFetching ? 0.6 : 1 }}>
            <Table.ScrollContainer minWidth={1000} type="native">
              <Table verticalSpacing="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th w={170}>시각</Table.Th>
                    <Table.Th w={170}>종류</Table.Th>
                    <Table.Th w={220}>사용자</Table.Th>
                    <Table.Th w={170}>대상</Table.Th>
                    <Table.Th w={140}>IP</Table.Th>
                    <Table.Th miw={140}>상세</Table.Th>
                    <Table.Th w={150}>브라우저</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data && logs.length === 0 && (
                    <Table.Tr><Table.Td colSpan={7}><Text size="sm" c="dimmed" ta="center" py="md">조건에 맞는 접근 기록이 없습니다.</Text></Table.Td></Table.Tr>
                  )}
                  {logs.map((log) => (
                    <Table.Tr key={log.id}>
                      <Table.Td style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{formatDateTime(log.createdAt)}</Table.Td>
                      <Table.Td><EventBadge log={log} /></Table.Td>
                      <Table.Td>
                        <Text size="sm" truncate title={log.email ?? undefined}>{actorLabel(log)}</Text>
                        {log.memberName && log.email && <Text size="xs" c="dimmed" truncate>{log.email}</Text>}
                      </Table.Td>
                      <Table.Td><Text size="sm" truncate>{log.target ? targetLabel(log) : "-"}</Text></Table.Td>
                      {/* 거쳐 온 주소 경로는 마우스를 올리면 보임 */}
                      <Table.Td><Text size="sm" style={{ fontVariantNumeric: "tabular-nums" }} title={log.forwardedFor ? `경로: ${log.forwardedFor}` : undefined}>{log.ip ?? "-"}</Text></Table.Td>
                      {/* 설명으로 바꾼 글자, 원래 코드는 마우스를 올리면 보임 */}
                      <Table.Td><Text size="sm" c="dimmed" lineClamp={2} style={{ wordBreak: "keep-all" }} title={log.detail && detailLabel(log) !== log.detail ? log.detail : undefined}>{detailLabel(log)}</Text></Table.Td>
                      <Table.Td><Text size="sm" truncate title={log.userAgent ?? undefined}>{browserLabel(log.userAgent)}</Text></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Paper>
        )}

        {data && data.totalPages > 1 && (
          <Group justify="center">
            <Pagination total={data.totalPages} value={page + 1} onChange={(value) => setPage(value - 1)} size="sm" siblings={mobile ? 0 : 1} />
          </Group>
        )}
      </Stack>
    </Stack>
    </PageGate>
  );
}

// 주의 기록은 빨간 글자, 나머지는 회색
function EventBadge({ log }: { log: AccessLogDto }) {
  return (
    <Badge variant="light" color={isWarning(log) ? "red" : "gray"} radius="sm" fw={500} maw="none"
      styles={{ root: { textTransform: "none", flexShrink: 0 }, label: { overflow: "visible" } }}>
      {eventLabel(log)}
    </Badge>
  );
}
