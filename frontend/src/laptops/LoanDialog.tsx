import { useState } from "react";
import { Alert, Button, Group, Modal, Select, Stack, TextInput, Textarea } from "@mantine/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { createLoan, updateLoan } from "../api/laptops";
import type { LaptopDto, LoanDto, LoanRequest } from "../api/laptops";
import { listMembers } from "../api/members";
import type { MemberDto } from "../api/members";
import { listSubTeams, listTeams } from "../api/teams";
import { useLastValue } from "../layout/useLastValue";
import { fromLocalInput, toLocalInput } from "./loanTime";

interface Props {
  laptops: LaptopDto[];
  // 고칠 대여 (없으면 새 예약)
  loan: LoanDto | null;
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

// 노트북 예약 추가·수정 창: 노트북, 사용 시작·끝, 내용, 주관부서/팀(목록에서 고르거나 직접 입력), 담당자, 비고
// 창은 늘 두고 열고 닫기만 해서 다른 창처럼 열리고 닫히는 애니메이션이 보이게 함 (닫히는 동안은 마지막 내용 유지)
// seq: 열 때마다 새 값, 입력 칸을 처음 상태로 되돌리는 데 씀
export function LoanDialog({ dialog, laptops, onClose, onSaved }: {
  dialog: { loan: LoanDto | null; seq: number } | null;
  laptops: LaptopDto[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const shown = useLastValue(dialog);
  return (
    <Modal opened={dialog !== null} onClose={onClose} title={shown?.loan ? "노트북 예약 수정" : "노트북 예약"} centered>
      {shown && <LoanForm key={shown.seq} laptops={laptops} loan={shown.loan} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function LoanForm({ laptops, loan, onClose, onSaved }: Props) {
  const start = loan ? new Date(loan.startsAt) : defaultStart();
  const [laptopId, setLaptopId] = useState<string | null>(loan ? String(loan.laptopId) : laptops[0] ? String(laptops[0].id) : null);
  const [startsAt, setStartsAt] = useState(toLocalInput(start));
  const [endsAt, setEndsAt] = useState(toLocalInput(loan ? new Date(loan.endsAt) : new Date(start.getTime() + 2 * 3_600_000)));
  const [purpose, setPurpose] = useState(loan?.purpose ?? "");
  const [organization, setOrganization] = useState(loan?.organization ?? "");
  const [memberId, setMemberId] = useState<string | null>(loan?.memberId != null ? String(loan.memberId) : null);
  const [note, setNote] = useState(loan?.note ?? "");

  const { data: members = [] } = useQuery({ queryKey: ["members", false], queryFn: () => listMembers(false) });
  const { data: teams = [] } = useQuery({ queryKey: ["teams"], queryFn: listTeams, staleTime: 5 * 60_000 });
  const { data: subTeams = {} } = useQuery({ queryKey: ["teams", "sub"], queryFn: listSubTeams, staleTime: 5 * 60_000 });
  // 부서 관리에 있는 부서·팀에서만 고름 (예전 기록의 목록에 없는 값은 비워서 다시 고르게 함)
  const organizations = Array.from(new Set(teams.flatMap((team) => [team, ...(subTeams[team] ?? [])])));
  const validOrganization = organizations.includes(organization) ? organization : "";

  // 담당자는 주관부서/팀을 고른 뒤 그 부서·팀 사람 중에서 (부서를 고르면 그 아래 팀 사람까지)
  const inOrganization = (m: MemberDto, org: string) => !!org && (m.team === org || m.subTeam === org);
  const candidates = members.filter((m) => m.active && (inOrganization(m, organization) || String(m.id) === memberId));
  const pickOrganization = (org: string) => {
    setOrganization(org);
    const current = members.find((m) => String(m.id) === memberId);
    if (current && !inOrganization(current, org)) setMemberId(null);
  };

  const from = fromLocalInput(startsAt);
  const to = fromLocalInput(endsAt);
  const periodError = from && to && to <= from ? "종료 일시는 시작 일시보다 뒤여야 합니다." : null;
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
        <Group grow align="flex-start">
          <TextInput type="datetime-local" label="시작 일시" withAsterisk value={startsAt} onChange={(e) => setStartsAt(e.currentTarget.value)} />
          <TextInput type="datetime-local" label="종료 일시" withAsterisk value={endsAt} onChange={(e) => setEndsAt(e.currentTarget.value)}
            error={periodError} />
        </Group>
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
