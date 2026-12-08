import { Alert, Badge, Box, Button, Group, Loader, Paper, Stack, Text, Title } from "@mantine/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listSpaces } from "../api/spaces";
import { getMyWeeklyReportHistory } from "../api/weeklyReports";
import type { MyWeeklyReportEntry, WeeklyReportItem } from "../api/weeklyReports";
import { currentWeek, formatStamp, weekRange, weekTitle } from "./week";

const STATUS_LABELS: Record<MyWeeklyReportEntry["status"], string> = { NONE: "미작성", DRAFT: "임시 저장", SUBMITTED: "제출" };

// 항목 한 줄: 프로젝트 태그 + 내용 (+ 100% 미만이면 진행률)
function ItemLine({ item, spaceName }: { item: WeeklyReportItem; spaceName: (id: number | null) => string }) {
  return (
    <Text component="li" size="sm" lh={1.6}>
      <Badge size="sm" radius="sm" variant="default" fw={500} mr={6} style={{ textTransform: "none", verticalAlign: 1 }}>
        {spaceName(item.spaceId)}
      </Badge>
      {item.content}
      {item.progress !== null && item.progress < 100 && <Text span size="xs" c="dimmed" ml={4}>{item.progress}%</Text>}
    </Text>
  );
}

function ItemSection({ title, items, spaceName }: {
  title: string; items: WeeklyReportItem[]; spaceName: (id: number | null) => string;
}) {
  return (
    <Box>
      <Text size="xs" fw={600} c="dimmed" mb={4}>{title}</Text>
      {items.length === 0 ? <Text size="sm" c="dimmed">작성한 내용이 없습니다.</Text> : (
        <Stack component="ul" gap={2} m={0} p={0} style={{ listStyle: "none" }}>
          {items.map((item, i) => <ItemLine key={i} item={item} spaceName={spaceName} />)}
        </Stack>
      )}
    </Box>
  );
}

// 나의 업무: 내가 쓴 주간 업무를 최근 주부터 나열, 각 주에서 바로 작성 화면으로
export function MyWorkPage() {
  const history = useInfiniteQuery({
    queryKey: ["weeklyReport", "me", "history"],
    queryFn: ({ pageParam }) => getMyWeeklyReportHistory(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
  });
  const { data: spaces = [] } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  const spaceName = (id: number | null) => spaces.find((s) => s.id === id)?.name ?? "기타";
  const reports = history.data?.pages.flatMap((p) => p.reports) ?? [];

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <Title order={1} fz={24} fw={700}>나의 업무</Title>
        <Button component={Link} to={`/weekly-report/write?week=${currentWeek()}`} variant="default">주간 업무 작성하기</Button>
      </Group>

      {history.isError && <Alert color="red">주간 업무 목록을 불러오지 못했습니다.</Alert>}
      {history.isPending && <Group justify="center" py="xl"><Loader size="sm" /></Group>}
      {history.isSuccess && reports.length === 0 && (
        <Paper withBorder radius={10} px={18} py={24}>
          <Text size="sm" c="dimmed" ta="center">작성한 주간 업무가 없습니다.</Text>
        </Paper>
      )}

      {reports.map((r) => (
        <Paper key={r.weekStart} withBorder radius={10} px={18} py={14} component="section" aria-label={weekTitle(r.weekStart, true)}>
          <Group justify="space-between" wrap="wrap" gap="xs" mb={10}>
            <Group gap={8} align="baseline" wrap="wrap">
              <Text fw={700}>{weekTitle(r.weekStart, true)}</Text>
              <Text size="sm" c="dimmed">{weekRange(r.weekStart, false)}</Text>
              <Badge size="sm" radius="sm" variant={r.status === "SUBMITTED" ? "light" : "default"}
                color={r.status === "SUBMITTED" ? "green" : undefined} style={{ textTransform: "none" }}>
                {STATUS_LABELS[r.status]}
              </Badge>
            </Group>
            <Group gap={10}>
              <Text size="xs" c="dimmed">{r.submittedAt ? `${formatStamp(r.submittedAt)} 제출` : `${formatStamp(r.updatedAt)} 저장`}</Text>
              <Button component={Link} to={`/weekly-report/write?week=${r.weekStart}`} variant="subtle" color="gray" size="compact-sm">
                수정
              </Button>
            </Group>
          </Group>
          <Stack gap={12}>
            <ItemSection title="이번 주 진행 사항" items={r.done} spaceName={spaceName} />
            <ItemSection title="다음 주 진행 예정 사항" items={r.plan} spaceName={spaceName} />
            {r.issue && (
              <Box>
                <Text size="xs" fw={600} c="dimmed" mb={4}>이슈 · 요청</Text>
                <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.issue}</Text>
              </Box>
            )}
          </Stack>
        </Paper>
      ))}

      {history.hasNextPage && (
        <Group justify="center">
          <Button variant="default" onClick={() => history.fetchNextPage()} loading={history.isFetchingNextPage}>이전 주 더 보기</Button>
        </Group>
      )}
    </Stack>
  );
}
