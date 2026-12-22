import { useState } from "react";
import { Alert, Button, Group, Input, Modal, SegmentedControl, Select, Stack, Text, TextInput, Textarea } from "@mantine/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { createLoan, updateLoan } from "../api/laptops";
import type { LaptopDto, LoanDto, LoanRequest } from "../api/laptops";
import { listMembers } from "../api/members";
import type { MemberDto } from "../api/members";
import { listSubTeams, listTeams } from "../api/teams";
import { useDepartmentName } from "../members/department";
import { useLastValue } from "../layout/useLastValue";
import { fromLocalInput, joinLocalInput, shiftLocalInput, splitLocalInput, timeOptions, toLocalInput } from "./loanTime";
import { DateField } from "../layout/DateField";

interface Props {
  laptops: LaptopDto[];
  // 고칠 대여 (없으면 새 예약)
  loan: LoanDto | null;
  // 새 예약에서 처음 골라 둘 노트북 (없으면 목록 첫 노트북)
  laptopId?: number;
  onClose: () => void;
  onSaved: () => void;
}

// 새 예약 기본값: 다음 정시부터 2시간
function defaultStart(): Date {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

const HOUR = 3_600_000;
// 사용 시간 빠른 선택 (시작 일시 기준으로 종료 일시를 맞춤)
const DURATIONS = [1, 2, 3, 4];
// "퇴근 시각까지" 버튼의 시각
const END_OF_DAY = "18:00";

// 날짜 칸 + 30분 단위 시각 선택 (datetime-local 값 하나를 날짜·시각 두 칸으로 나눠 입력)
// 직접 입력은 막고 고르기만 함: 날짜 칸은 공통 달력에서, 시각은 목록에서만
function DateTimeField({ label, value, onChange, error }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}) {
  const { date, time } = splitLocalInput(value);
  return (
    <Input.Wrapper label={label} withAsterisk error={error}>
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <DateField aria-label={`${label} 날짜`} value={date} style={{ flex: 1 }} error={!!error}
          onChange={(next) => next && onChange(joinLocalInput(next, time))} />
        <Select aria-label={`${label} 시각`} w={104} allowDeselect={false} maxDropdownHeight={240} error={!!error}
          data={timeOptions(time)} value={time || null} onChange={(v) => v && onChange(joinLocalInput(date, v))} />
      </Group>
    </Input.Wrapper>
  );
}

// 노트북 예약 추가·수정 창: 노트북, 사용 시작·끝, 내용, 주관부서/팀(목록에서 고르거나 직접 입력), 담당자, 비고
// 창은 늘 두고 열고 닫기만 해서 다른 창처럼 열리고 닫히는 애니메이션이 보이게 함 (닫히는 동안은 마지막 내용 유지)
// seq: 열 때마다 새 값, 입력 칸을 처음 상태로 되돌리는 데 씀
export function LoanDialog({ dialog, laptops, onClose, onSaved }: {
  dialog: { loan: LoanDto | null; seq: number; laptopId?: number } | null;
  laptops: LaptopDto[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const shown = useLastValue(dialog);
  return (
    <Modal opened={dialog !== null} onClose={onClose} title={shown?.loan ? "노트북 예약 수정" : "노트북 예약"} centered>
      {shown && <LoanForm key={shown.seq} laptops={laptops} loan={shown.loan} laptopId={shown.laptopId} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function LoanForm({ laptops, loan, laptopId: initialLaptopId, onClose, onSaved }: Props) {
  const start = loan ? new Date(loan.startsAt) : defaultStart();
  const [laptopId, setLaptopId] = useState<string | null>(
    loan ? String(loan.laptopId) : initialLaptopId ? String(initialLaptopId) : laptops[0] ? String(laptops[0].id) : null);
  const [startsAt, setStartsAt] = useState(toLocalInput(start));
  const [endsAt, setEndsAt] = useState(toLocalInput(loan ? new Date(loan.endsAt) : new Date(start.getTime() + 2 * 3_600_000)));
  const [purpose, setPurpose] = useState(loan?.purpose ?? "");
  const [organization, setOrganization] = useState(loan?.organization ?? "");
  const [memberId, setMemberId] = useState<string | null>(loan?.memberId != null ? String(loan.memberId) : null);
  const [note, setNote] = useState(loan?.note ?? "");

  const { data: members = [] } = useQuery({ queryKey: ["members", false], queryFn: () => listMembers(false) });
  const { data: teams = [] } = useQuery({ queryKey: ["teams"], queryFn: listTeams, staleTime: 5 * 60_000 });
  const { data: subTeams = {} } = useQuery({ queryKey: ["teams", "sub"], queryFn: listSubTeams, staleTime: 5 * 60_000 });
  const departmentName = useDepartmentName();
  // 부서 관리에 있는 사업부·부서·팀에서만 고름 (예전 기록의 목록에 없는 값은 비워서 다시 고르게 함)
  const organizations = Array.from(new Set([departmentName, ...teams.flatMap((team) => [team, ...(subTeams[team] ?? [])])]));
  const validOrganization = organizations.includes(organization) ? organization : "";

  // 담당자는 주관부서/팀을 고른 뒤 그 부서·팀 사람 중에서 (고른 조직의 아래 단계까지, 사업부는 직속을 포함한 전체)
  const inOrganization = (m: MemberDto, org: string) => !!org && (org === departmentName || m.team === org || m.subTeam === org);
  const candidates = members.filter((m) => m.active && (inOrganization(m, organization) || String(m.id) === memberId));
  const pickOrganization = (org: string) => {
    setOrganization(org);
    const current = members.find((m) => String(m.id) === memberId);
    if (current && !inOrganization(current, org)) setMemberId(null);
  };

  const from = fromLocalInput(startsAt);
  const to = fromLocalInput(endsAt);
  const periodError = from && to && to <= from ? "종료 일시는 시작 일시보다 뒤여야 합니다." : null;
  const duration = from && to ? to.getTime() - from.getTime() : null;

  // 시작 일시를 바꾸면 사용 시간을 그대로 두고 종료 일시도 같이 옮김 (사용 시간이 올바를 때만)
  const changeStart = (next: string) => {
    const nextFrom = fromLocalInput(next);
    if (nextFrom && from && duration && duration > 0) setEndsAt(shiftLocalInput(startsAt, nextFrom.getTime() - from.getTime() + duration));
    setStartsAt(next);
  };
  // 빠른 선택: 시작 일시 + n시간, 또는 시작한 날 퇴근 시각까지
  const endOfDay = joinLocalInput(splitLocalInput(startsAt).date, END_OF_DAY);
  const endOfDayDisabled = !from || (fromLocalInput(endOfDay)?.getTime() ?? 0) <= from.getTime();
  const canSave = !!laptopId && !!from && !!to && !periodError && purpose.trim().length > 0 && !!validOrganization && !!memberId;

  const save = useMutation({
    mutationFn: () => {
      const request: LoanRequest = {
        laptopId: Number(laptopId), startsAt: from!.toISOString(), endsAt: to!.toISOString(), purpose: purpose.trim(),
        organization: organization.trim(), memberId: memberId ? Number(memberId) : null, note: note.trim(),
      };
      return loan ? updateLoan(loan.id, request) : createLoan(request);
    },
    onSuccess: onSaved,
  });

  return (
      <Stack>
        {save.error && <Alert color="red" style={{ whiteSpace: "pre-line" }}>{save.error instanceof ApiError ? save.error.message : "저장하지 못했습니다."}</Alert>}
        <Select label="노트북" withAsterisk data={laptops.map((l) => ({ value: String(l.id), label: l.name }))} value={laptopId}
          onChange={setLaptopId} allowDeselect={false} />
        <DateTimeField label="시작 일시" value={startsAt} onChange={changeStart} />
        <Stack gap={6}>
          <DateTimeField label="종료 일시" value={endsAt} onChange={setEndsAt} error={periodError} />
          {/* 앱의 다른 보기 전환과 같은 세그먼트 모양, 지금 사용 시간과 맞는 칸이 선택 상태 (맞는 칸이 없으면 선택 없음) */}
          <Group gap={6} wrap="wrap">
            <Text fz="xs" c="dimmed" style={{ flexShrink: 0 }}>사용 시간</Text>
            <SegmentedControl size="xs" aria-label="사용 시간 선택" disabled={!from}
              value={endsAt === endOfDay ? "eod" : DURATIONS.find((hours) => duration === hours * HOUR)?.toString() ?? ""}
              onChange={(v) => setEndsAt(v === "eod" ? endOfDay : shiftLocalInput(startsAt, Number(v) * HOUR))}
              data={[
                ...DURATIONS.map((hours) => ({ value: String(hours), label: `${hours}시간` })),
                { value: "eod", label: `${END_OF_DAY}까지`, disabled: endOfDayDisabled },
              ]} />
          </Group>
        </Stack>
        <TextInput label="내용" withAsterisk placeholder="예: 기획1팀 회의" maxLength={200} value={purpose}
          onChange={(e) => setPurpose(e.currentTarget.value)} />
        <Select label="주관부서 / 팀" withAsterisk placeholder="선택" searchable data={organizations}
          value={validOrganization || null} onChange={(v) => pickOrganization(v ?? "")} />
        <Select label="담당자" withAsterisk searchable disabled={!validOrganization} placeholder={validOrganization ? "선택" : "주관 부서/팀을 먼저 선택해 주세요."}
          data={candidates.map((m) => ({ value: String(m.id), label: m.name }))}
          value={memberId} onChange={setMemberId} />
        <Textarea label="비고" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>취소</Button>
          <Button onClick={() => save.mutate()} disabled={!canSave} loading={save.isPending}>{loan ? "저장" : "예약"}</Button>
        </Group>
      </Stack>
  );
}
