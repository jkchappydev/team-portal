import { useEffect, useState } from "react";
import { useMediaQuery } from "@mantine/hooks";
import type { CSSProperties, KeyboardEvent } from "react";
import { ActionIcon, Alert, Box, Button, Group, Menu, Modal, Paper, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { deleteLoan, LAPTOPS_KEY, listLaptops, listLoans, LOANS_KEY, toggleReturned } from "../api/laptops";
import type { LaptopDto, LoanDto } from "../api/laptops";
import { useCurrentUser } from "../user/currentUser";
import { RankBadge } from "../members/RankBadge";
import { CalendarIcon } from "../layout/SidebarIcons";
import { useLastValue } from "../layout/useLastValue";
import { showToast } from "../toast/toastStore";
import { LaptopListDialog } from "./LaptopListDialog";
import { LoanDialog } from "./LoanDialog";
import { formatDate, formatDay, formatPeriod, inUse, monthRange, returnLabel } from "./loanTime";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { SkeletonRows, SkeletonTableRows } from "../layout/LoadingSkeleton";
import { PageGate } from "../layout/PageGate";
import { ChevronLineIcon } from "../documents/DefaultIcons";

const DAY_MS = 24 * 3_600_000;

// 노트북 한 대의 지금 상태: 사용 중 → 반납 전(끝났는데 반납 안 함) → 다음 예약 → 예약 없음
// word: 막대와 같은 색으로 보일 상태 글자, detail: 그 뒤 시간·담당자 (없으면 null)
// color·shade: 막대와 상태 글자가 같이 쓰는 색 (사용 중·반납 전은 진한 7, 사용 가능은 밝은 5)
function laptopStatus(laptop: LaptopDto, loans: LoanDto[], now: Date): { color: string; shade: number; label: string; word: string; detail: string | null } {
  const mine = loans.filter((loan) => loan.laptopId === laptop.id);
  const current = mine.find((loan) => inUse(loan, now));
  if (current) return { color: "orange", shade: 7, label: "사용 중", word: "사용 중", detail: `${formatPeriod(current.startsAt, current.endsAt)} · ${current.memberName ?? "-"}` };
  const overdue = mine.find((loan) => !loan.returnedOn && new Date(loan.endsAt) <= now);
  if (overdue) return { color: "red", shade: 7, label: "반납 전", word: "반납 전", detail: `${formatPeriod(overdue.startsAt, overdue.endsAt)} · ${overdue.memberName ?? "-"}` };
  const next = mine.filter((loan) => new Date(loan.startsAt) > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  if (next) return { color: "green", shade: 5, label: "사용 가능", word: "다음 예약", detail: `${formatPeriod(next.startsAt, next.endsAt)} · ${next.memberName ?? "-"}` };
  return { color: "green", shade: 5, label: "사용 가능", word: "예약 없음", detail: null };
}

// 노트북 관리: 위에 노트북별 지금 상태, 아래에 달별 대여 기록 (누구나 예약·반납, 고치고 지우는 건 등록한 사람·담당자·관리자)
export function LaptopsPage() {
  const client = useQueryClient();
  const { user } = useCurrentUser();
  const admin = !!user?.admin;
  // 지금 시각 (상태 표시용, 1분마다 갱신)
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setToday(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [month, setMonth] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() }));
  // laptopId: 새 예약 창에서 처음 골라 둘 노트북 (카드를 눌러 열 때)
  const [dialog, setDialog] = useState<{ loan: LoanDto | null; seq: number; laptopId?: number } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [deleting, setDeleting] = useState<LoanDto | null>(null);
  // 삭제 확인 창이 닫히는 동안에도 문구 유지
  const deletingShown = useLastValue(deleting);
  // 즉시 반납 확인 창
  const [returning, setReturning] = useState<LoanDto | null>(null);
  const returningShown = useLastValue(returning);

  // 화면 진입 필수 데이터: 노트북 목록, 이번 달 대여 기록, 지금 상태용 대여 (받기 전 공통 로딩 표시, layout/PageGate)
  // 진입 뒤 다른 달로 옮겨 캐시가 없는 달을 받는 동안은 대여 기록 칸에 자리 표시
  const laptopsQuery = useQuery({ queryKey: LAPTOPS_KEY, queryFn: listLaptops });
  const { data: laptops = [] } = laptopsQuery;
  const range = monthRange(month.year, month.month);
  const loansQuery = useQuery({
    queryKey: [...LOANS_KEY, month.year, month.month],
    queryFn: () => listLoans(range.from, range.to),
  });
  const { data: loans = [], error, isPending: loansLoading } = loansQuery;
  // 지금 상태: 앞뒤 30일 대여 (1분마다 새로 받음)
  const aroundQuery = useQuery({
    queryKey: [...LOANS_KEY, "around"],
    queryFn: () => listLoans(new Date(Date.now() - 30 * DAY_MS), new Date(Date.now() + 30 * DAY_MS)),
    refetchInterval: 60_000,
  });
  const { data: around = [] } = aroundQuery;
  const refresh = () => void client.invalidateQueries({ queryKey: LOANS_KEY });

  const returned = useMutation({ mutationFn: (id: number) => toggleReturned(id), onSuccess: () => { refresh(); setReturning(null); } });
  const remove = useMutation({ mutationFn: (id: number) => deleteLoan(id), onSuccess: () => { refresh(); setDeleting(null); } });
  const canEdit = (loan: LoanDto) => admin || (user !== null && (loan.createdBy === user.id || loan.memberId === user.id));
  const shift = (delta: number) => setMonth(({ year, month: m }) => {
    const date = new Date(year, m + delta, 1);
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  // 좁은 화면은 가로 스크롤 표 대신 기록마다 한 덩어리 목록
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  // 반납 여부 칸: 반납했으면 반납 시점 글자, 아니면 반납하기 버튼
  const returnCell = (loan: LoanDto) => loan.returnedOn ? (
    <Text size="sm" c="dimmed" title={`반납일 ${formatDate(loan.returnedOn)}`}>{returnLabel(loan.returnedOn, loan.endsAt)}</Text>
  ) : (
    <Button className="laptop-return danger-button" size="compact-sm" variant="default" fw={500} onClick={() => { returned.reset(); setReturning(loan); }}>반납하기</Button>
  );
  const loanMenu = (loan: LoanDto) => (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label={`${loan.purpose} 메뉴`}>⋯</ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {loan.returnedOn && <Menu.Item onClick={() => returned.mutate(loan.id)}>반납 취소</Menu.Item>}
        {canEdit(loan) && <Menu.Item onClick={() => setDialog({ loan, seq: Date.now() })}>예약 수정</Menu.Item>}
        {/* 연락처·부서원 메뉴처럼 삭제는 구분선 아래 빨간 글자 */}
        {canEdit(loan) && (
          <>
            <Menu.Divider />
            <Menu.Item color="red" onClick={() => { remove.reset(); setDeleting(loan); }}>예약 삭제</Menu.Item>
          </>
        )}
        {!loan.returnedOn && !canEdit(loan) && <Menu.Item disabled>등록한 사람·담당자만 고칠 수 있습니다</Menu.Item>}
      </Menu.Dropdown>
    </Menu>
  );

  return (
    <PageGate queries={[laptopsQuery, loansQuery, aroundQuery]} errorMessage="노트북 정보를 불러오지 못했습니다.">
    <Stack maw={PAGE_MAX_WIDTH} gap="xl">
      <PageHeader>
        <PageTitle>노트북 관리</PageTitle>
        <Group gap="xs">
          {admin && <Button variant="default" onClick={() => setListOpen(true)}>노트북 관리</Button>}
          <Button onClick={() => setDialog({ loan: null, seq: Date.now() })} disabled={laptops.length === 0}>예약하기</Button>
        </Group>
      </PageHeader>

      {/* 노트북별 지금 상태 */}
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md">
        {laptops.map((laptop) => {
          const status = laptopStatus(laptop, around, today);
          // 지금 사용할 수 있는 노트북만 카드를 눌러 바로 예약 (사용 중·반납 전은 누를 수 없음)
          const reservable = status.label === "사용 가능";
          const reserve = () => setDialog({ loan: null, seq: Date.now(), laptopId: laptop.id });
          return (
            // 왼쪽 세로 막대 색으로 상태 (주황 사용 중, 빨강 반납 전, 초록 사용 가능), 아래 줄에 시간·담당자
            <Paper key={laptop.id} withBorder radius="md" py="md" pr="md" pl={30} className="laptop-card"
              style={{ "--laptop-status": `var(--mantine-color-${status.color}-${status.shade})` } as CSSProperties}
              aria-label={`${laptop.name} ${status.label}`}
              {...(reservable && {
                "data-reservable": true, role: "button", tabIndex: 0, title: "예약하기", onClick: reserve,
                onKeyDown: (event: KeyboardEvent) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  reserve();
                },
              })}>
              <Group gap={6} wrap="nowrap" align="baseline">
                <Text fw={600} truncate>{laptop.name}</Text>
                {laptop.memo && <Text size="xs" c="dimmed" truncate style={{ flexShrink: 1 }}>{laptop.memo}</Text>}
              </Group>
              <Group gap={6} wrap="nowrap" mt={6} c={`${status.color}.${status.shade}`}>
                <CalendarIcon />
                <Text size="sm" truncate>
                  <Text span size="sm" fw={500} c={`${status.color}.${status.shade}`}>{status.word}</Text>
                  {status.detail && <Text span size="sm" c="dimmed">{` · ${status.detail}`}</Text>}
                </Text>
              </Group>
            </Paper>
          );
        })}
      </SimpleGrid>

      {/* 달별 대여 기록 (내용·비고가 남는 폭을 나눠 쓰고 나머지 열은 글자 길이에 맞춰 한 줄, 가로 스크롤은 다 안 들어갈 때만) */}
      <Stack gap="sm">
        <Group justify="space-between">
          <Group gap={4}>
            {/* 근무 상황표·주간 업무와 같은 화살표 (선 아이콘, 큰 누름 영역) */}
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="이전 달" onClick={() => shift(-1)}><ChevronLineIcon direction="left" size={18} /></ActionIcon>
            <Title order={5} w={110} ta="center">{month.year}년 {month.month + 1}월</Title>
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="다음 달" onClick={() => shift(1)}><ChevronLineIcon direction="right" size={18} /></ActionIcon>
          </Group>
          <Text size="xs" c="dimmed">사용 후 반납하기 버튼을 눌러 주세요.</Text>
        </Group>
        {error && <Alert color="red">대여 기록을 불러오지 못했습니다.</Alert>}
        {returned.error && returning === null && <Alert color="red">{returned.error instanceof ApiError ? returned.error.message : "반납 처리하지 못했습니다."}</Alert>}
        {mobile ? (
          // 좁은 화면: 노트북·반납 여부·메뉴 한 줄, 아래로 표 머리글과 같은 이름을 붙인 사용 일시·내용·주관부서 / 팀·담당자·신청일·비고
          <Paper withBorder radius="md" component="ul" m={0} p={0} style={{ listStyle: "none", overflow: "hidden" }} aria-label="대여 기록">
            {/* 받기 전(캐시 없음)에는 "없습니다" 안내 대신 공통 자리 표시 */}
            {loansLoading && !error && <li><SkeletonRows rows={4} rowHeight={72} divided /></li>}
            {!loansLoading && loans.length === 0 && <Text component="li" size="sm" c="dimmed" ta="center" py="lg">대여 기록이 없습니다.</Text>}
            {loans.map((loan) => (
              <Box component="li" key={loan.id} px={16} py={12} className="laptop-loan-item">
                <Group justify="space-between" wrap="nowrap" gap={8}>
                  <Text size="sm" fw={600} truncate>{loan.laptopName}</Text>
                  <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                    {returnCell(loan)}
                    {loanMenu(loan)}
                  </Group>
                </Group>
                {/* 값만으로는 무엇인지 알기 어려워(내용 "456", 비고 "+" 등) 표 머리글과 같은 이름을 왼쪽에 붙임 */}
                <Box mt={8} className="laptop-loan-fields">
                  <Text size="xs" c="dimmed">사용 일시</Text>
                  <Text size="sm" style={{ fontVariantNumeric: "tabular-nums" }}>{formatPeriod(loan.startsAt, loan.endsAt)}</Text>
                  <Text size="xs" c="dimmed">내용</Text>
                  <Text size="sm">{loan.purpose}</Text>
                  <Text size="xs" c="dimmed">주관부서 / 팀</Text>
                  <Text size="sm">{loan.organization ?? "-"}</Text>
                  <Text size="xs" c="dimmed">담당자</Text>
                  {loan.memberName ? (
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm">{loan.memberName}</Text>
                      {loan.memberJobRank && <RankBadge rank={loan.memberJobRank} />}
                    </Group>
                  ) : <Text size="sm">-</Text>}
                  <Text size="xs" c="dimmed">신청일</Text>
                  <Text size="sm">{formatDay(new Date(loan.createdAt))}</Text>
                  {loan.note && (
                    <>
                      <Text size="xs" c="dimmed">비고</Text>
                      <Text size="sm">{loan.note}</Text>
                    </>
                  )}
                </Box>
              </Box>
            ))}
          </Paper>
        ) : (
        <Paper withBorder radius="md" px="md" py="xs">
          <Table.ScrollContainer minWidth={1000} type="native">
            <Table verticalSpacing="sm" className="laptop-loan-table">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={1} miw={78}>신청일</Table.Th>
                  <Table.Th w={1} miw={160}>노트북</Table.Th>
                  <Table.Th w={1} miw={150}>사용 일시</Table.Th>
                  <Table.Th w="60%" miw={130}>내용</Table.Th>
                  <Table.Th w={1} miw={130}>주관부서 / 팀</Table.Th>
                  <Table.Th w={1} miw={110}>담당자</Table.Th>
                  <Table.Th w={1} miw={90}>반납 여부</Table.Th>
                  <Table.Th w="40%" miw={100}>비고</Table.Th>
                  <Table.Th w={1} miw={48} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {loansLoading && !error && <SkeletonTableRows rows={4} columns={9} />}
                {!loansLoading && loans.length === 0 && (
                  <Table.Tr><Table.Td colSpan={9}><Text size="sm" c="dimmed" ta="center" py="md">대여 기록이 없습니다.</Text></Table.Td></Table.Tr>
                )}
                {loans.map((loan) => (
                  <Table.Tr key={loan.id}>
                    <Table.Td>{formatDay(new Date(loan.createdAt))}</Table.Td>
                    <Table.Td>{loan.laptopName}</Table.Td>
                    <Table.Td>{formatPeriod(loan.startsAt, loan.endsAt)}</Table.Td>
                    <Table.Td className="laptop-loan-wrap">{loan.purpose}</Table.Td>
                    <Table.Td><Text size="sm" truncate maw={160} title={loan.organization ?? undefined}>{loan.organization ?? "-"}</Text></Table.Td>
                    <Table.Td>
                      {loan.memberName ? (
                        <Group gap={6} wrap="nowrap">
                          <Text size="sm">{loan.memberName}</Text>
                          {loan.memberJobRank && <RankBadge rank={loan.memberJobRank} />}
                        </Group>
                      ) : "-"}
                    </Table.Td>
                    <Table.Td>{returnCell(loan)}</Table.Td>
                    <Table.Td className="laptop-loan-wrap"><Text size="sm" lineClamp={2} title={loan.note ?? undefined}>{loan.note ?? ""}</Text></Table.Td>
                    <Table.Td>{loanMenu(loan)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
        )}
      </Stack>

      <LoanDialog dialog={dialog} laptops={laptops} onClose={() => setDialog(null)} onSaved={() => { refresh(); setDialog(null); showToast("저장되었습니다"); }} />
      <LaptopListDialog opened={listOpen} laptops={laptops} onClose={() => setListOpen(false)} />
      <Modal opened={returning !== null} onClose={() => setReturning(null)} title="지금 반납하시겠습니까?" centered>
        {returned.error && <Alert color="red" mb="sm">{returned.error instanceof ApiError ? returned.error.message : "반납 처리하지 못했습니다."}</Alert>}
        <Text size="sm" mb="md">{returningShown ? `${returningShown.laptopName} · ${formatPeriod(returningShown.startsAt, returningShown.endsAt)}` : ""} 오늘 날짜로 반납 처리합니다.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setReturning(null)}>취소</Button>
          <Button variant="default" className="danger-button" loading={returned.isPending} onClick={() => returning && returned.mutate(returning.id)}>반납하기</Button>
        </Group>
      </Modal>
      <Modal opened={deleting !== null} onClose={() => setDeleting(null)} title="예약을 삭제하시겠습니까?" centered>
        {remove.error && <Alert color="red" mb="sm">{remove.error instanceof ApiError ? remove.error.message : "삭제하지 못했습니다."}</Alert>}
        <Text size="sm" mb="md">{deletingShown ? `${deletingShown.laptopName} · ${formatPeriod(deletingShown.startsAt, deletingShown.endsAt)}` : ""} 삭제하면 되돌릴 수 없습니다.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setDeleting(null)}>취소</Button>
          <Button variant="default" className="danger-button" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>삭제</Button>
        </Group>
      </Modal>
    </Stack>
    </PageGate>
  );
}
