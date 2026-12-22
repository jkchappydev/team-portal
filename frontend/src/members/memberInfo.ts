import type { JobRank, MemberDto } from "../api/members";

// 부서·팀 선택 칸에서 "직속"(바로 위 조직에 속함)을 뜻하는 값 (서버에는 빈 값으로 보냄, 빈 문자열은 선택 전)
export const DIRECT = "__direct__";

// 이름·부서·팀·직책·전화번호·내선번호 입력값
export interface MemberInfoValues {
  // 이름 (비우면 지금 이름 그대로 둠: 가입 직후에는 구글 계정 이름)
  name: string;
  department: string;
  // 화면의 부서 (사업부에 바로 속하면 DIRECT)
  team: string;
  // 화면의 팀 (부서에 바로 속하거나 팀이 없는 부서면 DIRECT)
  subTeam: string;
  jobRank: JobRank | null;
  phone: string;
  extension: string;
}

export function toMemberInfoValues(
  member: Pick<MemberDto, "department" | "team" | "subTeam" | "jobRank" | "phone" | "extension"> & { name?: string | null },
): MemberInfoValues {
  // 사업부는 정했는데 부서가 없으면 사업부 직속, 부서는 정했는데 팀이 없으면 부서 직속
  const team = member.team ?? (member.department ? DIRECT : "");
  return {
    name: member.name ?? "",
    department: member.department ?? "",
    team, subTeam: member.subTeam ?? (team ? DIRECT : ""), jobRank: member.jobRank ?? null,
    phone: member.phone ?? "", extension: member.extension ?? "",
  };
}

// 모든 칸 필수(부서·팀은 직속도 선택으로 인정), 사업부는 저장할 때 자동으로 넣음, 전화번호는 국번 포함 9자리 이상
export function isMemberInfoComplete(values: MemberInfoValues): boolean {
  return !!values.team && !!values.subTeam && !!values.jobRank
    && values.phone.replace(/\D/g, "").length >= 9 && !!values.extension.trim();
}

const affiliationValue = (value: string) => (value === DIRECT ? "" : value.trim());

// 서버로 보낼 값 (앞뒤 공백 제거, 사업부는 한 곳이라 지금 사업부 이름)
export function memberInfoRequest(values: MemberInfoValues, department: string) {
  const name = values.name.trim();
  return {
    // 이름은 적었을 때만 보냄 (비우면 서버의 지금 이름 유지)
    ...(name ? { name } : {}),
    department,
    team: affiliationValue(values.team),
    subTeam: values.team === DIRECT ? "" : affiliationValue(values.subTeam),
    jobRank: values.jobRank!,
    phone: values.phone.trim(), extension: values.extension.trim(),
  };
}
