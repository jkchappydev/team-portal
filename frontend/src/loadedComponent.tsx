import { useEffect, useSyncExternalStore } from "react";
import type { ComponentType, ReactNode } from "react";

interface LoadState<P> {
  component: ComponentType<P> | null;
  error: unknown;
}

// 나중에 받는 화면 조각을 받는 즉시 그리는 부품 (React.lazy 대신 사용)
// React.lazy는 대기 표시를 한 번 그리면 조각이 곧바로 와도 약 300ms 동안 그대로 두어 그만큼 화면이 늦게 나옴
// - preload: 화면이 필요해지기 전에 미리 받기 시작 (여러 번 불러도 한 번만 받음)
// - 받지 못하면 그릴 때 오류를 던져 상위 오류 화면이 처리
export function loadedComponent<P extends object>(load: () => Promise<ComponentType<P>>, fallback: ReactNode = null) {
  let state: LoadState<P> = { component: null, error: null };
  let started = false;
  const listeners = new Set<() => void>();
  // 서버에서 미리 그린 화면과 첫 화면이 같도록 처음에는 항상 대기 표시
  const initial = state;

  const update = (next: LoadState<P>) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const preload = () => {
    if (started) return;
    started = true;
    load().then(
      (component) => update({ component, error: null }),
      (error: unknown) => update({ component: null, error: error ?? new Error("화면 조각을 받지 못했습니다.") }),
    );
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  function LoadedComponent(props: P) {
    const { component: Component, error } = useSyncExternalStore(subscribe, () => state, () => initial);
    useEffect(preload, []);
    if (error) throw error;
    return Component ? <Component {...props} /> : <>{fallback}</>;
  }
  return Object.assign(LoadedComponent, { preload });
}
