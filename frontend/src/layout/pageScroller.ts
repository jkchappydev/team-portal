// 본문을 스크롤하는 요소: 넓은 화면은 탭 막대 아래 본문 스크롤 영역(AppLayout .app-scroll), 좁은 화면은 문서 전체라 null
export function pageScroller(): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(".app-scroll");
  if (!el) return null;
  const { overflowY } = getComputedStyle(el);
  return overflowY === "auto" || overflowY === "scroll" ? el : null;
}
