import { Anchor, Box, Button, Group, ScrollArea, Skeleton, Stack, Text } from "@mantine/core";
import { ToneBadge } from "../members/RankBadge";
import type { BadgeTone } from "../members/RankBadge";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listSpaces } from "../api/spaces";
import { getTeamWeeklyReport } from "../api/weeklyReports";
import { useCurrentUser } from "../user/currentUser";
import { currentWeek, formatStamp } from "../weekly/week";
import { useActiveTeam } from "../useActiveTeam";
import { Panel } from "./Panel";
import { ItemContent } from "../weekly/ItemContent";

const tagStyle = { flexShrink: 0, textTransform: "none" } as const;

// 메인 "이번 주 주간 업무": 내 상태와 팀 전체의 이번 주 한 일(프로젝트별)
export function WeeklyReportPanel() {
  const week = currentWeek();
  const { user } = useCurrentUser();
  // 팀 전용: 고른 팀이 바뀌면 다시 받음 (팀은 요청 머리글로 감)
  const activeTeam = useActiveTeam();
  const team = useQuery({ queryKey: ["weeklyReport", "team", week, activeTeam], queryFn: () => getTeamWeeklyReport(week) });
  const { data: spaces = [] } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  const members = team.data?.members ?? [];
  const mine = members.find((m) => m.memberId === user?.id);
  const issues = members.filter((m) => m.issue).length;
  // 사이드바 순서대로 프로젝트별 묶음, 프로젝트를 고르지 않은 항목은 맨 끝 "기타"
  const groups = [...spaces.map((s) => ({ id: s.id as number | null, name: s.name })), { id: null, name: "기타" }]
    .map((g) => ({
      ...g,
      items: members.flatMap((m) => m.done.filter((d) => d.spaceId === g.id).map((d) => ({ who: m.name, item: d }))),
    }))
    .filter((g) => g.items.length > 0);
  // 내 상태: 미작성(빨강) · 작성 중(회색, 예전 임시 저장분) · 작성 완료(초록, 저장 시각)
  const myBadge: { label: string; tone: BadgeTone } = !mine || mine.status === "NONE" ? { label: "미작성", tone: "red" }
    : mine.status === "DRAFT" ? { label: "작성 중", tone: "gray" } : { label: "작성 완료", tone: "green" };
  const submitted = mine?.status === "SUBMITTED";

  return (
    <Panel title="이번 주 주간 업무" action={
      <Group gap={12}>
        {issues > 0 && <Anchor component={Link} to="/weekly-report" size="sm">이슈·요청 {issues}건</Anchor>}
        <Anchor component={Link} to="/weekly-report" size="sm" aria-label="주간 업무 자세히">자세히</Anchor>
      </Group>
    }>
      {team.isError && <Text size="sm" c="red">주간 업무를 불러오지 못했습니다.</Text>}
      <Group gap={10} wrap="nowrap" py={8} pl={12} pr={8} style={{ borderRadius: "var(--radius-md)" }} bg="var(--mantine-color-default-hover)">
        <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>내 주간 업무</Text>
        <Group gap={8} wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
          {team.isPending ? <Skeleton h={18} w={48} radius="sm" animate={false} />
            : <ToneBadge tone={myBadge.tone} style={tagStyle}>{myBadge.label}</ToneBadge>}
          {submitted && <Text size="sm" c="dimmed" truncate>{formatStamp(mine.submittedAt!)}</Text>}
        </Group>
        {/* 미작성은 앱 공통 주요 버튼(흑백). variant="filled"를 직접 주면 Mantine이 파란 바탕을 인라인으로 넣어 공통 색 규칙이 빠짐 */}
        <Button component={Link} to={`/weekly-report/write?week=${week}`} variant={submitted ? "default" : undefined} size="xs" className={submitted ? undefined : "home-cta"}
          // 받기 전에는 작성·수정 중 어느 쪽인지 몰라 자리만 차지
          style={team.isPending ? { visibility: "hidden" } : undefined}>
          {submitted ? "수정하기" : "작성하기"}
        </Button>
      </Group>
      {team.isPending ? (
        // 받기 전: 프로젝트 줄 높이(37px)로 몇 줄 자리 표시 ("작성된 업무가 없습니다"가 먼저 보이지 않게)
        <Box mt="sm" aria-busy style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
          {Array.from({ length: 3 }, (_, index) => (
            <Group key={index} h={37} px={8} gap={12} wrap="nowrap" style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}>
              <Skeleton h={12} w={100} radius="sm" animate={false} />
              <Skeleton h={12} w="50%" radius="sm" animate={false} />
            </Group>
          ))}
        </Box>
      ) : groups.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">아직 작성된 팀 주간 업무가 없습니다.</Text>
      ) : (
        <Box mt="sm" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
          <ScrollArea.Autosize mah={320} type="auto">
            {groups.map((g) => (
              <Group key={g.id ?? "none"} gap={12} wrap="nowrap" align="flex-start" py={8} px={8}
                style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}>
                <Text size="sm" fw={600} w={120} style={{ flexShrink: 0 }} truncate>{g.name}</Text>
                <Stack gap={3} style={{ flex: 1, minWidth: 0 }}>
                  {g.items.map(({ who, item }, i) => {
                    // 진행률을 적지 않았거나 0%(일정에서 가져온 시작 전 작업·화살표로 들어간 0 포함)면 진행 상태 배지를 붙이지 않음
                    const hasProgress = item.progress !== null && item.progress > 0;
                    const ongoing = hasProgress && item.progress! < 100;
                    return (
                      <Group key={i} gap={6} wrap="nowrap" align="flex-start">
                        <ToneBadge tone="gray" style={tagStyle}>{who}</ToneBadge>
                        {hasProgress && (
                          <ToneBadge tone={ongoing ? "green" : "blue"} style={tagStyle}>
                            {ongoing ? "진행" : "완료"}
                          </ToneBadge>
                        )}
                        <Text size="sm" lh="20px" style={{ wordBreak: "keep-all", overflowWrap: "anywhere" }}>
                          <ItemContent item={item} />
                          {ongoing && <Text span size="xs" c="dimmed" ml={4}>{item.progress}%</Text>}
                        </Text>
                      </Group>
                    );
                  })}
                </Stack>
              </Group>
            ))}
          </ScrollArea.Autosize>
        </Box>
      )}
    </Panel>
  );
}
