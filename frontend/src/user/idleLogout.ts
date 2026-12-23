import { useEffect } from "react";
import { reportActivity } from "../api/auth";

// 이 시간 동안 조작이 없으면 로그아웃 (서버 application.yml의 session-idle-timeout과 같은 값)
export const IDLE_LIMIT_MS = 4 * 60 * 60_000;
// 조작 중에도 서버에는 이 간격으로 한 번만 알림
export const REPORT_INTERVAL_MS = 5 * 60_000;
export const IDLE_CHECK_MS = 30_000;
const SAVE_INTERVAL_MS = 1_000;

// 여러 탭이 마지막 조작 시각을 함께 씀 (한 탭에서 작업 중이면 다른 탭도 유지)
export const ACTIVITY_KEY = "portal.lastActivityAt";

export function isIdleExpired(): boolean {
  const last = Number(localStorage.getItem(ACTIVITY_KEY));
  return last > 0 && Date.now() - last >= IDLE_LIMIT_MS;
}

// 마우스·키보드·터치 조작을 지켜보다가 제한 시간 동안 없으면 onIdle 실행
export function watchActivity(onIdle: () => void): () => void {
  let expired = false;
  let savedAt = 0;
  let reportedAt = 0;
  let reportTimer: number | undefined;
  let pointer: { x: number; y: number } | null = null;

  const report = () => {
    reportTimer = undefined;
    reportedAt = Date.now();
    // 실패하면 다음 조작 때 바로 다시 알림
    reportActivity().catch(() => { reportedAt = 0; });
  };
  const record = () => {
    const now = Date.now();
    if (now - savedAt >= SAVE_INTERVAL_MS) {
      savedAt = now;
      localStorage.setItem(ACTIVITY_KEY, String(now));
    }
    if (reportTimer !== undefined) return;
    const wait = reportedAt + REPORT_INTERVAL_MS - now;
    if (wait <= 0) report();
    // 간격 안의 마지막 조작도 빠지지 않게 간격이 끝날 때 알림
    else reportTimer = window.setTimeout(report, wait);
  };
  const check = () => {
    if (!expired && isIdleExpired()) {
      expired = true;
      window.clearTimeout(reportTimer);
      onIdle();
    }
    return expired;
  };
  // 절전에서 깨어난 직후의 조작으로 연장되지 않게 만료부터 확인
  const onInput = () => { if (!check()) record(); };
  const onPointerMove = (event: PointerEvent) => {
    // 화면 내용이 바뀌면 마우스가 멈춰 있어도 이동 이벤트가 생기므로 실제로 움직였을 때만 인정
    const moved = pointer !== null && (pointer.x !== event.screenX || pointer.y !== event.screenY);
    pointer = { x: event.screenX, y: event.screenY };
    if (moved) onInput();
  };

  const options = { capture: true, passive: true };
  const inputs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  inputs.forEach((name) => window.addEventListener(name, onInput, options));
  window.addEventListener("pointermove", onPointerMove, options);
  document.addEventListener("visibilitychange", check);
  const checkTimer = window.setInterval(check, IDLE_CHECK_MS);
  // 로그인하거나 화면을 새로 연 것도 조작으로 봄 (이전 로그인 때 남은 시각도 여기서 바뀜)
  record();

  return () => {
    inputs.forEach((name) => window.removeEventListener(name, onInput, options));
    window.removeEventListener("pointermove", onPointerMove, options);
    document.removeEventListener("visibilitychange", check);
    window.clearInterval(checkTimer);
    window.clearTimeout(reportTimer);
  };
}

export function IdleWatcher({ onIdle }: { onIdle: () => void }) {
  useEffect(() => watchActivity(onIdle), [onIdle]);
  return null;
}
