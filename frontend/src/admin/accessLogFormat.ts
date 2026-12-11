import type { AccessEvent, AccessLogDto } from "../api/accessLogs";

export const EVENT_LABELS: Record<AccessEvent, string> = {
  LOGIN_SUCCESS: "로그인",
  LOGIN_DENIED: "로그인 차단",
  LOGIN_FAILURE: "로그인 실패",
  LOGOUT: "로그아웃",
  LINK_ACCOUNT_VIEW: "계정 정보 조회",
  LINK_ACCOUNT_LIMITED: "조회 한도 초과",
  SESSION_REJECTED: "세션 차단",
};

// 살펴봐야 할 기록: 차단·실패·한도 초과·세션 차단, 다른 팀·없는 링크 계정 정보 조회 시도, 개인 계정 예외 로그인
export function isWarning(log: AccessLogDto): boolean {
  return log.event === "LOGIN_DENIED" || log.event === "LOGIN_FAILURE" || log.event === "LINK_ACCOUNT_LIMITED"
    || log.event === "SESSION_REJECTED" || (log.event === "LOGIN_SUCCESS" && (log.detail ?? "").startsWith("개인 계정"))
    || (log.event === "LINK_ACCOUNT_VIEW" && (log.detail ?? "").startsWith("거부"));
}

// 종류 글자 (거부된 조회는 "계정 정보 조회 거부")
export function eventLabel(log: AccessLogDto): string {
  if (log.event === "LINK_ACCOUNT_VIEW" && (log.detail ?? "").startsWith("거부")) return "계정 정보 조회 거부";
  return EVENT_LABELS[log.event];
}

// 누가: 팀원 이름 → 이메일 → 지워진 팀원 번호
export function actorLabel(log: AccessLogDto): string {
  if (log.memberName) return log.memberName;
  if (log.email) return log.email;
  if (log.memberId !== null) return `삭제된 팀원 (${log.memberId})`;
  return "-";
}

// 대상: 링크 제목, 지워졌거나 다른 팀 링크면 번호만
export function targetLabel(log: AccessLogDto): string {
  if (log.targetLabel) return log.targetLabel;
  const linkId = log.target?.startsWith("link:") ? log.target.slice("link:".length) : null;
  if (linkId) return `링크 ${linkId}`;
  return log.target ?? "-";
}

// 브라우저 정보를 "Chrome · Windows"처럼 줄임 (알 수 없으면 앞부분 그대로)
export function browserLabel(userAgent: string | null): string {
  if (!userAgent) return "-";
  const browser = /Edg\//.test(userAgent) ? "Edge"
    : /Whale\//.test(userAgent) ? "Whale"
    : /Chrome\//.test(userAgent) ? "Chrome"
    : /Firefox\//.test(userAgent) ? "Firefox"
    : /Safari\//.test(userAgent) ? "Safari"
    : null;
  const os = /Windows/.test(userAgent) ? "Windows"
    : /Android/.test(userAgent) ? "Android"
    : /iPhone|iPad/.test(userAgent) ? "iOS"
    : /Mac OS X/.test(userAgent) ? "macOS"
    : /Linux/.test(userAgent) ? "Linux"
    : null;
  if (browser && os) return `${browser} · ${os}`;
  if (browser || os) return (browser ?? os)!;
  return userAgent.split(" ")[0];
}

const pad = (value: number) => String(value).padStart(2, "0");

// 2026-12-11 09:02:14
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

// 구글 로그인 단계 오류 코드 → 관리자가 읽을 설명
const LOGIN_ERRORS: Record<string, string> = {
  invalid_state_parameter: "로그인 요청 확인 실패(만료되었거나 위조된 요청)",
  authorization_request_not_found: "로그인 요청 정보 없음(만료되었거나 직접 호출한 요청)",
  access_denied: "사용자가 구글 로그인을 취소함",
  invalid_token_response: "구글 인증 응답 확인 실패",
  invalid_id_token: "구글 인증 응답 확인 실패",
  invalid_nonce: "구글 인증 응답 확인 실패",
  invalid_user_info_response: "구글 사용자 정보 조회 실패",
  invalid_request: "잘못된 로그인 요청",
  server_error: "구글 인증 서버 오류",
  temporarily_unavailable: "구글 인증 서버 일시 장애",
};

// 계정 정보 조회 거부 사유 (서버 오류 코드 → 설명)
const DENIED_REASONS: Record<string, string> = {
  NOT_FOUND: "다른 팀 링크이거나 없는 링크",
  FORBIDDEN: "접근 권한 없음",
  INTERNAL_ERROR: "서버 오류로 조회 실패(암호화 키 불일치 등)",
};

// 상세 칸 글자 (알 수 없는 코드는 그대로)
export function detailLabel(log: AccessLogDto): string {
  const detail = log.detail ?? "";
  if (!detail) return "";
  if (log.event === "LOGIN_FAILURE") return LOGIN_ERRORS[detail] ?? detail;
  if (detail.startsWith("거부: ")) {
    const code = detail.slice("거부: ".length);
    return DENIED_REASONS[code] ?? detail;
  }
  return detail;
}
