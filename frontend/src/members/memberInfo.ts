import type { JobRank, MemberDto } from "../api/members";

// 팀 선택 칸에서 "부서 직속"(팀 없이 부서에 바로 속함, 예: 상무)을 뜻하는 값 (서버에는 빈 팀으로 보냄)
export const DEPARTMENT_DIRECT = "__department_direct__";

// 이름·부서·팀·직책·전화번호·내선번호 입력값
export interface MemberInfoValues {
  // 이름 (비우면 지금 이름 그대로 둠: 가입 직후에는 구글 계정 이름)
  name: string;
  department: string;
  team: string;
  // 하위 팀 (선택, 하위 팀이 없는 팀은 빈 값)
  subTeam: string;
  jobRank: JobRank | null;
  phone: string;
  extension: string;
}

export function toMemberInfoValues(
  member: Pick<MemberDto, "department" | "team" | "subTeam" | "jobRank" | "phone" | "extension"> & { name?: string | null },
): MemberInfoValues {
  return {
    name: member.name ?? "",
    department: member.department ?? "",
    // 부서는 정했는데 팀이 없으면 부서 직속
    team: member.team ?? (member.department ? DEPARTMENT_DIRECT : ""), subTeam: member.subTeam ?? "", jobRank: member.jobRank ?? null,
    phone: member.phone ?? "", extension: member.extension ?? "",
  };
}

// 팀(하위 팀) 말고 모든 칸 필수, 사업부는 저장할 때 자동으로 넣음, 전화번호는 국번 포함 9자리 이상
export function isMemberInfoComplete(values: MemberInfoValues): boolean {
  return !!values.team.trim() && !!values.jobRank
    && values.phone.replace(/\D/g, "").length >= 9 && !!values.extension.trim();
}

// 서버로 보낼 값 (앞뒤 공백 제거, 사업부는 한 곳이라 지금 사업부 이름)
export function memberInfoRequest(values: MemberInfoValues, department: string) {
  const name = values.name.trim();
  return {
    // 이름은 적었을 때만 보냄 (비우면 서버의 지금 이름 유지)
    ...(name ? { name } : {}),
    department,
    team: values.team === DEPARTMENT_DIRECT ? "" : values.team.trim(),
    subTeam: values.team === DEPARTMENT_DIRECT ? "" : values.subTeam.trim(),
    jobRank: values.jobRank!,
    phone: values.phone.trim(), extension: values.extension.trim(),
  };
}
