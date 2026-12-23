"use client";

import { Component, StrictMode, useEffect } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { loadedComponent } from "../../src/loadedComponent";

// 앱 본체가 실제로 그려졌는지 표시 (layout의 부팅 감시 스크립트가 스크립트 오류 때 안내 화면을 띄울지 판단)
function MountedMark() {
  useEffect(() => {
    document.documentElement.setAttribute("data-app-mounted", "");
  }, []);
  return null;
}

// 기존 앱은 브라우저 전용(localStorage·window·공동 편집)이라 서버에서 미리 그리지 않음
// 앱 본체 조각을 받아 그릴 때 표시를 붙임 (조각이 깨지면 표시가 없어 안내 화면이 뜸)
const App = loadedComponent(() => import("../../src/App").then(({ default: Inner }) => {
  function AppWithMark() {
    return (
      <>
        <MountedMark />
        <Inner />
      </>
    );
  }
  return AppWithMark;
}));
// 브라우저에서는 첫 그리기를 기다리지 않고 바로 받기 시작
if (typeof window !== "undefined") App.preload();

// 배포 직후 예전 화면이 새 스크립트 조각을 찾지 못한 경우 (한 번만 자동 새로고침)
const RELOAD_FLAG = "portal.chunkReloaded";
function isChunkLoadError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed/i.test(text);
}

// 화면 오류 안내 (빈 화면 대신 원인과 새로고침 버튼을 보여 줌)
export function AppCrashFallback() {
  return (
    <div role="alert" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ maxWidth: 360, textAlign: "center", fontFamily: "system-ui, sans-serif", lineHeight: 1.6 }}>
        <p style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 600 }}>화면을 불러오지 못했습니다.</p>
        <p style={{ margin: "0 0 16px", fontSize: 14, opacity: 0.7 }}>새로고침 후에도 같으면 브라우저의 방문 기록 및 웹 사이트 데이터를 지운 뒤 다시 시도해 주세요.</p>
        <button type="button" onClick={() => window.location.reload()}
          style={{ padding: "8px 20px", fontSize: 14, borderRadius: 999, border: "1px solid currentColor", background: "transparent", color: "inherit", cursor: "pointer" }}>
          새로고침
        </button>
      </div>
    </div>
  );
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("화면 오류", error, info.componentStack);
    // 스크립트 조각을 못 받은 경우는 새 화면을 받으면 풀리므로 한 번만 자동 새로고침
    try {
      if (isChunkLoadError(error) && !sessionStorage.getItem(RELOAD_FLAG)) {
        sessionStorage.setItem(RELOAD_FLAG, "1");
        window.location.reload();
      }
    } catch {
      // sessionStorage를 못 쓰는 환경은 안내 화면만 보여 줌
    }
  }

  render() {
    return this.state.failed ? <AppCrashFallback /> : this.props.children;
  }
}

export function ClientOnly() {
  return (
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}
