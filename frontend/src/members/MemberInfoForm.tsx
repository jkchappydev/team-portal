import { useState } from "react";
import { Alert, Button, Group, Select, Stack, TextInput } from "@mantine/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { listSubTeams, listTeams } from "../api/teams";
import { ApiError } from "../api/client";
import { JOB_RANKS, updateMember } from "../api/members";
import { formatExtension, formatPhone } from "./phone";
import type { JobRank, MemberDto } from "../api/members";
import { DIRECT, isMemberInfoComplete, memberInfoRequest, toMemberInfoValues } from "./memberInfo";
import { DEFAULT_DEPARTMENT, useDepartmentName } from "./department";
import type { MemberInfoValues } from "./memberInfo";

interface Props {
  member: Pick<MemberDto, "id" | "name" | "department" | "team" | "subTeam" | "jobRank" | "phone" | "extension">;
  submitLabel: string;
  onSaved: () => void;
  onCancel?: () => void;
  // 미리보기: 저장하지 않고 onSaved만 부름
  preview?: boolean;
  // 최초 입력: 이름 칸을 비워 두고, 비우면 구글 계정 이름으로 표시된다고 안내
  firstSetup?: boolean;
}

// 서버에서 이름을 받기 전 기본 부서 (테스트에서도 씀)
export const DEPARTMENTS = [DEFAULT_DEPARTMENT];

// 목록에 없는 예전 값도 고를 수 있게 함께 보여 줌
function withCurrent(options: string[], current: string | null | undefined): string[] {
  return current && !options.includes(current) ? [...options, current] : options;
}

// 부서·팀 선택 목록: 단계와 관계없이 맨 위에 "사업부 직속"
function affiliationOptions(names: string[]) {
  return [{ value: DIRECT, label: "사업부 직속" }, ...names.map((name) => ({ value: name, label: name }))];
}

interface FieldsProps {
  // 이름 칸을 비웠을 때 쓰이는 지금 이름 (안내용 placeholder)
  name: string;
  // 이름 칸 아래 안내 문구
  nameDescription?: string;
  // 원래 부서·팀 (목록에 없는 예전 값도 고를 수 있게 함께 보여 줌)
  originalTeam?: string | null;
  originalSubTeam?: string | null;
  values: MemberInfoValues;
  onChange: (values: MemberInfoValues) => void;
}

// 팀원 정보 입력 칸 (저장 버튼 없이 값만 다룸, 설정 창은 공통 저장 버튼으로 저장)
export function MemberInfoFields({ name, nameDescription, originalTeam, originalSubTeam, values, onChange }: FieldsProps) {
  const set = (patch: Partial<MemberInfoValues>) => onChange({ ...values, ...patch });
  // 고른 부서의 하위 팀 (원래 고른 부서·팀 그대로면 목록에 없는 예전 팀도 함께 보여 줌)
  const { data: teams } = useQuery({ queryKey: ["teams"], queryFn: listTeams, staleTime: 5 * 60_000 });
  // 고른 팀의 하위 팀 (하위 팀이 없는 팀이면 칸을 숨김)
  const { data: subTeamsByTeam } = useQuery({ queryKey: ["teams", "sub"], queryFn: listSubTeams, staleTime: 5 * 60_000 });
  const subTeamsOf = (team: string) => withCurrent(subTeamsByTeam?.[team] ?? [], team === originalTeam ? originalSubTeam : null);
  const subTeams = subTeamsOf(values.team);
  // 두 목록을 모두 받은 뒤에만 부서를 바꿀 수 있음 (팀이 있는 부서인지 알아야 함)
  const ready = !!teams && !!subTeamsByTeam;
  return (
    <Stack>
      {/* 이름: 비우면 지금 이름(가입 직후에는 구글 계정 이름) 그대로 */}
      <TextInput label="이름" placeholder={name} description={nameDescription} value={values.name} maxLength={50}
        onChange={(e) => set({ name: e.currentTarget.value })} />
      {/* 부서 (화면 용어 부서 = 서버의 team) */}
      <Select label="부서" withAsterisk placeholder="부서 선택" data={affiliationOptions(withCurrent(teams ?? [], originalTeam))}
        disabled={!ready} value={values.team || null}
        onChange={(v) => {
          // 부서를 바꾸면 팀은 다시 선택, 팀이 없는 부서와 사업부 직속은 고를 팀이 없으므로 직속
          const team = v ?? "";
          if (team !== values.team) set({ team, subTeam: subTeamsOf(team).length > 0 ? "" : DIRECT });
        }} allowDeselect={false} />
      {/* 팀 (서버의 subTeam): 팀이 있는 부서에서만 */}
      {subTeams.length > 0 && (
        <Select label="팀" withAsterisk placeholder="팀 선택" data={affiliationOptions(subTeams)} value={values.subTeam || null}
          onChange={(v) => set({ subTeam: v ?? "" })} allowDeselect={false} />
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
// 이름은 선택(비우면 지금 이름 유지), 부서·팀(팀이 있는 부서만)·직책·전화번호·내선번호는 필수
export function MemberInfoForm({ member, submitLabel, onSaved, onCancel, preview = false, firstSetup = false }: Props) {
  const departmentName = useDepartmentName();
  const [values, setValues] = useState(() => ({ ...toMemberInfoValues(member), name: firstSetup ? "" : member.name }));
  const save = useMutation({
    mutationFn: () => updateMember(member.id, memberInfoRequest(values, departmentName)),
    onSuccess: onSaved,
  });
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      if (preview) onSaved();
      else save.mutate();
    }}>
      <Stack>
        <MemberInfoFields name={member.name} originalTeam={member.team} originalSubTeam={member.subTeam}
          nameDescription={firstSetup ? "입력하지 않으면 구글 계정 이름으로 표시됩니다." : undefined}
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
