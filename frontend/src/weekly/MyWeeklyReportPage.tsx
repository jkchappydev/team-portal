import { useState } from "react";
import {
  ActionIcon, Alert, Anchor, Badge, Box, Button, Group, Modal, NumberInput, Paper, Select, Stack, Text, Textarea, TextInput,
  ThemeIcon, Title, Tooltip,
} from "@mantine/core";
import { ToneBadge } from "../members/RankBadge";
import { PageGate, PageLoading } from "../layout/PageGate";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { listSpaces } from "../api/spaces";
import type { SpaceDto } from "../api/spaces";
import { getMyWeeklyReport, saveMyWeeklyReport } from "../api/weeklyReports";
import type { MyWeeklyReport, WeeklyReportItem } from "../api/weeklyReports";
import { useOverflowTooltip } from "../layout/useOverflowTooltip";
import { showToast } from "../toast/toastStore";
import { currentWeek, formatStamp, weekFromParam, weekRange, weekTitle } from "./week";
import { PageTitle } from "../layout/PageTitle";
import { ItemContent } from "./ItemContent";

// 화면에서 고치는 한 줄 (key는 줄을 지우거나 더해도 입력 칸이 섞이지 않게)
// other: 프로젝트 칸에서 "기타"를 고름 (저장은 프로젝트 없음과 같음, 고르지 않은 빈 칸과 화면에서만 구분)
interface Row extends WeeklyReportItem {
  key: number;
  other: boolean;
}

// 등록된 프로젝트에 없는 일을 고르는 선택지 (저장하면 프로젝트 없음 = 모아보기 "기타" 열)
const OTHER = "other";

let nextKey = 1;
// 저장된 항목은 내용이 있으므로 프로젝트가 없으면 "기타"로 보여 줌
const toRows = (items: WeeklyReportItem[]): Row[] => items.map((item) => ({ ...item, key: nextKey++, other: item.spaceId === null }));
const emptyRow = (): Row => ({ key: nextKey++, spaceId: null, content: "", progress: null, documentId: null, other: false });
// 빈 줄은 저장하지 않음
const toItems = (rows: Row[]): WeeklyReportItem[] =>
  rows.filter((r) => r.content.trim() !== "").map(({ spaceId, content, progress, documentId }) => ({ spaceId, content, progress, documentId }));
// 지난주 계획·수정한 페이지를 이미 가져왔는지 (같은 프로젝트·같은 내용)
const sameItem = (a: { spaceId: number | null; content: string }, b: { spaceId: number | null; content: string }) =>
  a.spaceId === b.spaceId && a.content.trim() === b.content.trim();

// 저장 확인 창 아이콘 (사이드바 주간 업무 메뉴와 같은 클립보드 모양에 체크, lucide clipboard-check)
function ClipboardCheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

// 프로젝트 이름 배지: 긴 이름은 최대 폭에서 "…"로 줄이고, 줄었을 때만 마우스를 올리면 전체 이름 툴팁
function ProjectTag({ spaceId, spaces }: { spaceId: number | null; spaces: SpaceDto[] }) {
  const name = spaces.find((s) => s.id === spaceId)?.name ?? "기타";
  const tip = useOverflowTooltip();
  return (
    <Tooltip label={name} opened={tip.opened} withArrow>
      <Badge variant="default" size="sm" className="tone-badge" data-tone="gray" maw={120} onMouseEnter={tip.onMouseEnter} onMouseLeave={tip.onMouseLeave}
        style={{ flexShrink: 0, textTransform: "none" }}>{name}</Badge>
    </Tooltip>
  );
}

// 오른쪽 목록의 이름 링크: 잘렸을 때만 마우스를 올리면 전체 이름 툴팁
function SideLink({ to, text }: { to: string; text: string }) {
  const tip = useOverflowTooltip();
  return (
    <Tooltip label={text} opened={tip.opened} withArrow>
      <Anchor component={Link} to={to} size="sm" c="inherit" style={{ flex: 1, minWidth: 0 }} truncate
        onMouseEnter={tip.onMouseEnter} onMouseLeave={tip.onMouseLeave}>{text}</Anchor>
    </Tooltip>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

// 한 일·계획 줄 목록 (프로젝트 · 내용 · 진행률 · 지우기)
function ItemRows({ label, rows, onChange, spaces, withProgress }: {
  label: string; rows: Row[]; onChange: (rows: Row[]) => void; spaces: SpaceDto[]; withProgress: boolean;
}) {
  const options = [...spaces.filter((s) => s.kind === "PROJECT").map((s) => ({ value: String(s.id), label: s.name })), { value: OTHER, label: "기타" }];
  const update = (key: number, patch: Partial<Row>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <Stack gap={8}>
      {rows.map((row, index) => (
        // 좁은 화면에서는 내용 칸이 다음 줄로 내려가 넓게 쓰임
        <Group key={row.key} gap={8} wrap="wrap" align="flex-start"
          style={{ paddingBottom: 8, borderBottom: "1px dashed var(--mantine-color-default-border)" }}>
          <Select style={{ flex: "0 0 160px" }} placeholder="프로젝트" data={options} clearable searchable
            aria-label={`${label} ${index + 1}번 프로젝트`} value={row.spaceId !== null ? String(row.spaceId) : row.other ? OTHER : null}
            onChange={(value) => update(row.key, value === null || value === OTHER
              ? { spaceId: null, other: value === OTHER } : { spaceId: Number(value), other: false })} />
          <TextInput style={{ flex: "1 1 240px", minWidth: 0 }} maxLength={300} placeholder="한 줄로 적어 주세요"
            aria-label={`${label} ${index + 1}번 내용`} value={row.content}
            onChange={(event) => update(row.key, { content: event.currentTarget.value })} />
          {withProgress && (
            <NumberInput style={{ flex: "0 0 88px" }} min={0} max={100} clampBehavior="strict" allowDecimal={false}
              suffix="%" placeholder="진행률" aria-label={`${label} ${index + 1}번 진행률`}
              value={row.progress ?? ""} onChange={(value) => update(row.key, { progress: value === "" ? null : Number(value) })} />
          )}
          <ActionIcon variant="subtle" color="gray" size={36} aria-label={`${label} ${index + 1}번 지우기`}
            onClick={() => onChange(rows.filter((r) => r.key !== row.key))}>
            <CloseIcon />
          </ActionIcon>
        </Group>
      ))}
      <Box>
        <Button variant="subtle" size="compact-sm" onClick={() => onChange([...rows, emptyRow()])}>항목 추가</Button>
      </Box>
    </Stack>
  );
}

// 작성 화면 구역 카드 (나의 업무 읽기 화면도 같이 씀)
export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Paper withBorder radius="var(--radius-lg)" p={20} component="section" aria-label={title}>
      <Group justify="space-between" align="baseline" mb="sm" gap="xs">
        <Title order={2} fz={16} fw={600}>{title}</Title>
        {hint && <Text size="sm" c="dimmed">{hint}</Text>}
      </Group>
      {children}
    </Paper>
  );
}

// 오른쪽 가져오기 목록 (일정 작업·수정한 페이지): 누르면 그 화면으로, "추가"는 이번 주 진행 사항에 넣음
function SideList({ title, empty, entries, spaces, done, onAdd }: {
  title: string; empty: string; entries: { key: number; to: string; item: WeeklyReportItem }[];
  spaces: SpaceDto[]; done: Row[]; onAdd: (item: WeeklyReportItem) => void;
}) {
  return (
    <Paper radius="var(--radius-lg)" p={16} bg="var(--mantine-color-default-hover)" component="section" aria-label={title}>
      <Group justify="space-between" mb={6}>
        <Title order={3} fz={14} fw={600}>{title}</Title>
        <Text size="xs" c="dimmed">{entries.length}개</Text>
      </Group>
      {entries.length === 0 ? <Text size="sm" c="dimmed">{empty}</Text> : (
        <Stack gap={0}>
          {entries.map(({ key, to, item }, index) => {
            const added = done.some((r) => sameItem(r, item));
            return (
              <Group key={key} gap={8} wrap="nowrap" py={6}
                style={{ borderBottom: index < entries.length - 1 ? "1px solid var(--mantine-color-default-border)" : undefined }}>
                <ProjectTag spaceId={item.spaceId} spaces={spaces} />
                <SideLink to={to} text={item.content} />
                {item.progress !== null && <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{item.progress}%</Text>}
                <Button variant="subtle" size="compact-sm" disabled={added}
                  aria-label={added ? undefined : `${item.content}을 이번 주 진행 사항에 추가`}
                  onClick={() => onAdd(item)}>{added ? "추가됨" : "추가"}</Button>
              </Group>
            );
          })}
        </Stack>
      )}
    </Paper>
  );
}

// 받아 온 보고로 입력 칸을 채운 편집 화면 (주가 바뀌면 상위에서 key로 다시 만듦)
function ReportForm({ week, report, spaces }: { week: string; report: MyWeeklyReport; spaces: SpaceDto[] }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // 저장 전 확인 창
  const [confirming, setConfirming] = useState(false);
  // 처음 쓰는 보고는 빈 줄 하나씩
  const [done, setDone] = useState<Row[]>(() => (report.done.length > 0 ? toRows(report.done) : [emptyRow()]));
  const [plan, setPlan] = useState<Row[]>(() => (report.plan.length > 0 ? toRows(report.plan) : [emptyRow()]));
  const [issue, setIssue] = useState(report.issue ?? "");
  const [saved, setSaved] = useState(report);
  // 저장하기 = 제출 (임시 저장 없이 저장하면 바로 모아보기에 제출로 반영, 저장한 뒤에도 고쳐 다시 저장 가능)
  const save = useMutation({
    mutationFn: () => saveMyWeeklyReport(week, { done: toItems(done), plan: toItems(plan), issue: issue.trim() || null, submit: true }),
    onSuccess: (next) => {
      setSaved(next);
      queryClient.setQueryData(["weeklyReport", "me", week], next);
      void queryClient.invalidateQueries({ queryKey: ["weeklyReport", "team", week] });
      void queryClient.invalidateQueries({ queryKey: ["weeklyReport", "me", "history"] });
      // 저장됐음을 알리고 그 주 모아보기로 이동 (모두 지우고 저장해도 같은 안내, 미작성으로 돌아감)
      showToast("저장되었습니다");
      navigate(week === currentWeek() ? "/weekly-report" : `/weekly-report?week=${week}`);
    },
    // 실패하면 확인 창을 닫고 화면 위 오류 안내로 보여 줌
    onError: () => setConfirming(false),
  });
  // 빈 줄을 하나 남겨 둔 채로 가져온 항목은 그 빈 줄 자리에 채움
  const append = (rows: Row[], item: WeeklyReportItem) => {
    const blank = rows.findIndex((r) => r.content.trim() === "" && r.spaceId === null && !r.other);
    if (blank < 0) return [...rows, { ...item, key: nextKey++, other: item.spaceId === null }];
    return rows.map((r, i) => (i === blank ? { ...item, key: r.key, other: item.spaceId === null } : r));
  };
  // 한 일·계획·이슈를 하나도 쓰지 않았는지 (빈 줄은 저장하지 않으므로 쓴 것으로 보지 않음)
  const empty = toItems(done).length === 0 && toItems(plan).length === 0 && issue.trim() === "";
  // 저장한 적 없는 빈 보고는 저장할 수 없고, 저장한 보고를 모두 지우고 저장하면 미작성으로 돌림
  const clearing = empty && saved.status !== "NONE";
  const blocked = empty && saved.status === "NONE";
  // DRAFT는 임시 저장 버튼이 있던 때 저장한 보고만 해당
  const status = saved.status === "SUBMITTED"
    ? `저장함 · ${formatStamp(saved.submittedAt!)}`
    : saved.status === "DRAFT" ? `작성 중 · ${formatStamp(saved.updatedAt!)}` : "저장하지 않음";

  return (
    <Stack gap={20}>
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
        <Stack gap={6}>
          <Text size="sm" c="dimmed">
            <Anchor component={Link} to={`/weekly-report?week=${week}`} size="sm" underline="never">주간 업무</Anchor> › {weekTitle(week, true)}
          </Text>
          <PageTitle>주간 업무 작성하기 · {weekRange(week)}</PageTitle>
        </Stack>
        <Group gap={8}>
          <Text size="sm" c="dimmed">{status}</Text>
          <Tooltip label="작성한 내용이 없습니다" disabled={!blocked} withArrow>
            {/* 비활성 버튼은 마우스 이벤트가 없어 툴팁이 안 뜨므로 감싼 칸에 붙임 */}
            <span>
              <Button disabled={blocked} onClick={() => setConfirming(true)}>저장</Button>
            </span>
          </Tooltip>
        </Group>
      </Group>
      {/* 질문 제목을 Modal.Title로 두어 창 이름(aria-labelledby)으로 연결 */}
      <Modal.Root opened={confirming} onClose={() => !save.isPending && setConfirming(false)} centered size={420} radius="md">
        <Modal.Overlay />
        <Modal.Content>
          <Modal.Body p="lg">
            <Stack gap="md">
              {/* 질문과 안내는 따로 줄을 두고, 주차·기간·저장될 내용은 아래 칸에 한 줄씩 */}
              <Group gap={12} wrap="nowrap" align="flex-start">
                <ThemeIcon variant="light" size={40} radius="xl" style={{ flexShrink: 0 }}><ClipboardCheckIcon /></ThemeIcon>
                <Stack gap={2} style={{ minWidth: 0 }}>
                  <Modal.Title fz={17} fw={700}>저장하시겠습니까?</Modal.Title>
                  <Text size="sm" c="dimmed">
                    {clearing ? "미작성으로 변경됩니다." : "저장하면 모아보기에 바로 반영됩니다."}
                  </Text>
                </Stack>
              </Group>
              <Paper radius="md" p="sm" bg="var(--mantine-color-default-hover)">
                <Text size="sm" fw={600}>{weekTitle(week, true)}</Text>
                <Text size="xs" c="dimmed">{weekRange(week)}</Text>
                <Group gap={6} mt={10}>
                  <ToneBadge tone="gray">진행 사항 {toItems(done).length}건</ToneBadge>
                  <ToneBadge tone="gray">예정 사항 {toItems(plan).length}건</ToneBadge>
                  <ToneBadge tone="gray">
                    이슈·요청 {issue.trim() ? "있음" : "없음"}
                  </ToneBadge>
                </Group>
              </Paper>
              <Group justify="flex-end" gap={8}>
                <Button variant="default" disabled={save.isPending} onClick={() => setConfirming(false)}>취소</Button>
                <Button loading={save.isPending} onClick={() => save.mutate()}>저장</Button>
              </Group>
            </Stack>
          </Modal.Body>
        </Modal.Content>
      </Modal.Root>
      {save.isError && (
        <Alert color="red">{save.error instanceof ApiError ? save.error.message : "저장하지 못했습니다."}</Alert>
      )}

      <Group align="flex-start" gap={24} wrap="wrap">
        <Stack gap={16} style={{ flex: "999 1 640px", minWidth: 0 }}>
          <Section title="지난주 진행 사항" hint="이어서 할 일은 ‘추가’를 눌러 다음 주 진행 예정 사항으로 넘기세요.">
            {report.previousDone.length === 0 ? (
              <Text size="sm" c="dimmed">진행 사항이 없습니다.</Text>
            ) : (
              <Stack gap={0}>
                {report.previousDone.map((item, index) => {
                  const added = plan.some((r) => sameItem(r, item));
                  return (
                    <Group key={index} gap={10} wrap="nowrap" py={8}
                      style={{ borderBottom: index < report.previousDone.length - 1 ? "1px solid var(--mantine-color-default-border)" : undefined }}>
                      <ProjectTag spaceId={item.spaceId} spaces={spaces} />
                      <Text size="sm" style={{ flex: 1, minWidth: 0 }}><ItemContent item={item} /></Text>
                      <Button variant="subtle" size="compact-sm" disabled={added}
                        aria-label={added ? undefined : `${item.content}을 다음 주 진행 예정 사항에 추가`}
                        onClick={() => setPlan((rows) => append(rows, { ...item, progress: null }))}>{added ? "추가됨" : "추가"}</Button>
                    </Group>
                  );
                })}
              </Stack>
            )}
          </Section>
          <Section title="이번 주 진행 사항" hint="오른쪽 목록에서 일정이나 수정한 페이지를 바로 가져올 수 있습니다.">
            <ItemRows label="이번 주 진행 사항" rows={done} onChange={setDone} spaces={spaces} withProgress />
          </Section>
          <Section title="다음 주 진행 예정 사항">
            <ItemRows label="다음 주 진행 예정 사항" rows={plan} onChange={setPlan} spaces={spaces} withProgress={false} />
          </Section>
          <Section title="이슈 · 요청">
            <Textarea rows={4} resize="vertical" maxLength={2000} aria-label="이슈 · 요청" value={issue}
              placeholder="막힌 일, 도움이 필요한 일, 팀장에게 전할 말을 적어 주세요. 없으면 비워 두세요."
              onChange={(event) => setIssue(event.currentTarget.value)} />
          </Section>
        </Stack>

        <Stack gap={12} style={{ flex: "1 1 320px", minWidth: 0 }}>
          <SideList title="이번 주 일정" empty="일정이 없습니다." spaces={spaces} done={done}
            entries={report.wbsTasks.map((task) => ({ key: task.id, to: `/wbs/${task.documentId}`,
              item: { spaceId: task.spaceId, content: task.name, progress: task.progress, documentId: task.documentId } }))}
            onAdd={(item) => setDone((rows) => append(rows, item))} />
          <SideList title="이번 주 수정한 페이지" empty="수정한 페이지가 없습니다." spaces={spaces} done={done}
            entries={report.editedPages.map((page) => {
              // 프로젝트 본문 페이지는 제목이 프로젝트 이름과 같아 배지 옆에 "프로젝트 본문"으로 표시 (추가해도 같은 문구)
              const home = spaces.some((s) => s.id === page.spaceId && s.homeDocumentId === page.id);
              return { key: page.id, to: `/documents/${page.id}`,
                item: { spaceId: page.spaceId, content: home ? "프로젝트 본문" : page.title || "제목 없음", progress: null, documentId: page.id } };
            })}
            onAdd={(item) => setDone((rows) => append(rows, item))} />
        </Stack>
      </Group>
    </Stack>
  );
}

// 내 주간보고 작성 화면 (주소 ?week=월요일, 없으면 이번 주)
export function MyWeeklyReportPage() {
  const [params] = useSearchParams();
  const week = weekFromParam(params.get("week"));
  const report = useQuery({ queryKey: ["weeklyReport", "me", week], queryFn: () => getMyWeeklyReport(week) });
  const spaces = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  // 화면 진입 필수 데이터: 고른 주의 내 보고와 프로젝트 목록 (받기 전 공통 로딩 표시, 실패는 안내와 다시 시도, layout/PageGate)
  // 진입 뒤 다른 주로 옮겨 캐시가 없는 주를 받는 동안도 같은 로딩 표시 (입력 칸이 주마다 새로 만들어지므로)
  return (
    <PageGate queries={[report, spaces]} errorMessage="주간 업무를 불러오지 못했습니다.">
      {report.data && spaces.data
        ? <ReportForm key={week} week={week} report={report.data} spaces={spaces.data} />
        : report.isError ? <Alert color="red">주간 업무를 불러오지 못했습니다.</Alert> : <PageLoading />}
    </PageGate>
  );
}
