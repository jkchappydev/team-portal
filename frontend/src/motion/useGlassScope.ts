import { useLayoutEffect } from "react";

// 글래스 재질 범위를 문서 맨 위(html)에 표시 (index.css html[data-glass], 포털 화면과 로그인 등 인증 화면 공통)
// CSS html:has(...)는 스타일을 다시 계산할 때마다 문서 전체를 뒤져 마우스 반응이 무거워져서 속성으로 대신함
export function useGlassScope(enabled = true) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    root.setAttribute("data-glass", "");
    return () => root.removeAttribute("data-glass");
  }, [enabled]);
}
