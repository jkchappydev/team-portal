import { PANEL_SELECTOR } from "../motion/panelMotion";

// 다크 글래스 칸의 안쪽 여백을 재서 --glass-pad로 둠 (index.css가 칸 안 표면 곡률 = 칸 곡률 - 여백으로 계산)
// 칸마다 여백이 달라(공통 Panel 18~20px, 파일 목록 6px 등) 화면별 값 없이 실제 여백을 씀
// 칸이 새로 그려지거나(데이터 도착) 창 크기로 여백이 바뀔 때 다음 프레임에 한 번만 다시 잼 (배치 계산 없이 스타일 값만 읽음)
function insetOf(panel: HTMLElement): number {
  const style = getComputedStyle(panel);
  const padding = Math.min(parseFloat(style.paddingTop), parseFloat(style.paddingLeft), parseFloat(style.paddingRight));
  return Math.round((Number.isFinite(padding) ? padding : 0) + (parseFloat(style.borderTopWidth) || 0));
}

export function installGlassNesting(root: HTMLElement): () => void {
  let frame = 0;
  const measure = () => {
    frame = 0;
    root.querySelectorAll<HTMLElement>(PANEL_SELECTOR).forEach((panel) => {
      const value = `${insetOf(panel)}px`;
      if (panel.style.getPropertyValue("--glass-pad") !== value) panel.style.setProperty("--glass-pad", value);
    });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  measure();
  const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
  observer?.observe(root, { childList: true, subtree: true });
  window.addEventListener("resize", schedule);
  return () => {
    observer?.disconnect();
    window.removeEventListener("resize", schedule);
    if (frame) cancelAnimationFrame(frame);
    root.querySelectorAll<HTMLElement>(PANEL_SELECTOR).forEach((panel) => panel.style.removeProperty("--glass-pad"));
  };
}
