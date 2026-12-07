import { useState } from "react";
import { Alert, Button, Group, Select, Stack, TextInput } from "@mantine/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { listSubTeams, listTeams } from "../api/teams";
import { ApiError } from "../api/client";
import { JOB_RANKS, updateMember } from "../api/members";
import { formatExtension, formatPhone } from "./phone";
import type { JobRank, MemberDto } from "../api/members";
import { DEPARTMENT_DIRECT, isMemberInfoComplete, memberInfoRequest, toMemberInfoValues } from "./memberInfo";
import { DEFAULT_DEPARTMENT, useDepartmentName } from "./department";
import type { MemberInfoValues } from "./memberInfo";

interface Props {
  member: Pick<MemberDto, "id" | "name" | "department" | "team" | "subTeam" | "jobRank" | "phone" | "extension">;
  submitLabel: string;
  onSaved: () => void;
  onCancel?: () => void;
  // 미리보기: 저장하지 않고 onSaved만 부름
  preview?: boolean;
}

// 서버에서 이름을 받기 전 기본 부서 (테스트에서도 씀)
export const DEPARTMENTS = [DEFAULT_DEPARTMENT];

// 목록에 없는 예전 값도 고를 수 있게 함께 보여 줌
function withCurrent(options: string[], current: string | null | undefined): string[] {
  return current && !options.includes(current) ? [...options, current] : options;
}

interface FieldsProps {
  name: string;
  // 원래 부서·팀 (목록에 없는 예전 값도 고를 수 있게 함께 보여 줌)
  originalDepartment: string | null | undefined;
  originalTeam?: string | null;
  values: MemberInfoValues;
  onChange: (values: MemberInfoValues) => void;
}

// 팀원 정보 입력 칸 (저장 버튼 없이 값만 다룸, 설정 창은 공통 저장 버튼으로 저장)
export function MemberInfoFields({ name, originalDepartment, originalTeam, values, onChange }: FieldsProps) {
  const set = (patch: Partial<MemberInfoValues>) => onChange({ ...values, ...patch });
  // 고를 수 있는 부서 (부서 한 곳, 관리자가 부서원 관리에서 이름 수정)
  const departments = [useDepartmentName()];
  // 고른 부서의 하위 팀 (원래 고른 부서·팀 그대로면 목록에 없는 예전 팀도 함께 보여 줌)
  const { data: allTeams = [] } = useQuery({ queryKey: ["teams"], queryFn: listTeams, staleTime: 5 * 60_000 });
  const teamsOf = (department: string) => (departments.includes(department) ? allTeams : []);
  const teams = teamsOf(values.department);
  const listedTeams = values.department === (originalDepartment ?? "") ? withCurrent(teams, originalTeam) : teams;
  // 팀 없이 부서에 바로 속하는 사람(상무 등)을 위해 맨 위에 "부서 직속"
  const teamOptions = listedTeams.length > 0 ? [{ value: DEPARTMENT_DIRECT, label: "부서 직속 (팀 없음)" }, ...listedTeams] : [];
  // 고른 팀의 하위 팀 (하위 팀이 없는 팀이면 칸을 숨김)
  const { data: subTeamsByTeam = {} } = useQuery({ queryKey: ["teams", "sub"], queryFn: listSubTeams, staleTime: 5 * 60_000 });
  const subTeamsOf = (team: string) => subTeamsByTeam[team] ?? [];
  const subTeamOptions = subTeamsOf(values.team);
  return (
    <Stack>
      {/* 이름은 가입한 구글 계정 이름 그대로 보여 주기만 함 */}
      <TextInput label="이름" value={name} readOnly variant="filled" description="구글 계정 이름으로 표시됩니다." />
      {/* 부서는 정해진 목록에서 고름 (예전에 직접 적은 부서는 목록에 함께 보여 값이 사라지지 않게 함) */}
      <Select label="부서" withAsterisk placeholder="부서 선택" data={withCurrent(departments, originalDepartment)} value={values.department || null}
        onChange={(v) => {
          const department = v ?? "";
          // 부서를 바꾸면 그 부서에 없는 팀은 비움
          const team = values.team === DEPARTMENT_DIRECT || teamsOf(department).includes(values.team) ? values.team : "";
          set({ department, team, subTeam: subTeamsOf(team).includes(values.subTeam) ? values.subTeam : "" });
        }} allowDeselect={false} />
      {/* 팀은 고른 부서의 하위 팀에서 고름 */}
      <Select label="팀" withAsterisk placeholder={teamOptions.length ? "팀 선택" : "부서를 먼저 고르세요"} data={teamOptions}
        disabled={teamOptions.length === 0} value={values.team || null}
        onChange={(v) => {
          // 팀을 바꾸면 그 팀에 없는 하위 팀은 비움
          const team = v ?? "";
          set({ team, subTeam: subTeamsOf(team).includes(values.subTeam) ? values.subTeam : "" });
        }} allowDeselect={false} />
      {/* 소속(하위 팀)은 하위 팀이 있는 팀에서만, 고르지 않아도 됨 */}
      {subTeamOptions.length > 0 && (
        <Select label="소속" placeholder="선택 안 함" data={subTeamOptions} value={values.subTeam || null}
          onChange={(v) => set({ subTeam: v ?? "" })} clearable />
      )}
      <Select label="직책" withAsterisk placeholder="직책 선택" data={JOB_RANKS} value={values.jobRank}
        onChange={(v) => set({ jobRank: v as JobRank | null })} />
      {/* 숫자만 쳐도 하이픈을 넣고, 내선번호는 숫자 3자리까지 */}
      <TextInput label="전화번호" withAsterisk placeholder="010-0000-0000" value={values.phone} maxLength={13} inputMode="tel"
        onChange={(e) => set({ phone: formatPhone(e.currentTarget.value) })} />
      <TextInput label="내선번호" withAsterisk placeholder="123" value={values.extension} maxLength={3} inputMode="numeric"
        onChange={(e) => set({ extension: formatExtension(e.currentTarget.value) })} />
    </Stack>
  );
}

// 팀원 정보 입력 양식 (팀원 정보 수정 창과 승인 후 내 정보 입력 화면에서 같이 사용)
// 이름은 구글 계정 이름 그대로 보여 주기만 하고, 부서·팀·직책·전화번호·내선번호는 모두 필수
export function MemberInfoForm({ member, submitLabel, onSaved, onCancel, preview = false }: Props) {
  const [values, setValues] = useState(() => toMemberInfoValues(member));
  const save = useMutation({
    mutationFn: () => updateMember(member.id, memberInfoRequest(values)),
    onSuccess: onSaved,
  });
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      if (preview) onSaved();
      else save.mutate();
    }}>
      <Stack>
        <MemberInfoFields name={member.name} originalDepartment={member.department} originalTeam={member.team}
          values={values} onChange={setValues} />
        {save.error && <Alert color="red">{save.error instanceof ApiError ? save.error.message : "저장하지 못했습니다."}</Alert>}
        <Group justify="flex-end">
          {onCancel && <Button variant="default" onClick={onCancel}>취소</Button>}
          <Button type="submit" loading={save.isPending} disabled={!isMemberInfoComplete(values)}>{submitLabel}</Button>
        </Group>
      </Stack>
    </form>
  );
}
