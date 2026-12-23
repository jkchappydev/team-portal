import { useEffect, useState } from "react";
import type { SessionStatus } from "../api/auth";

// 여러 탭이 같은 만료 시각을 봄 (한 탭에서 연장하면 다른 탭에도 적용)
export const SESSION_KEY = "portal.session";

interface StoredSession {
  expiresAt: number;
  extendable: boolean;
}

export interface SessionClock {
  seconds: number;
  extendable: boolean;
}

// 컴퓨터 시계가 서버와 달라도 맞도록 받은 순간부터 남은 시간을 더해 저장
export function saveSession({ remainingMs, extendable }: SessionStatus): void {
  const stored: StoredSession = { expiresAt: Date.now() + remainingMs, extendable };
  localStorage.setItem(SESSION_KEY, JSON.stringify(stored));
}

export function readSession(): SessionClock | null {
  try {
    const stored = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as StoredSession | null;
    if (!stored) return null;
    return { seconds: Math.max(0, Math.ceil((stored.expiresAt - Date.now()) / 1_000)), extendable: stored.extendable };
  } catch {
    return null;
  }
}

export const isSessionExpired = () => readSession()?.seconds === 0;

export function formatClock(seconds: number): string {
  return [Math.floor(seconds / 3_600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}

export function useSessionClock(): SessionClock | null {
  const [clock, setClock] = useState(readSession);
  useEffect(() => {
    const update = () => setClock(readSession());
    const timer = window.setInterval(update, 1_000);
    // 다른 탭에서 연장했거나 절전에서 깨어나면 바로 맞춤
    window.addEventListener("storage", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return clock;
}
