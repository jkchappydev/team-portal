import { useEffect } from "react";
import type { RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { prefersReducedMotion } from "../layout/reorderAnimation";

// 이동할 때 함께 넘기는 바뀐 블록 ID (주소에는 남기지 않아 새로고침하면 다시 표시되지 않음)
const STATE_KEY = "highlightBlockIds";
// 하이라이트가 머물렀다 사라지는 시간
export const FLASH_MS = 2400;
// 편집기가 블록을 그릴 때까지 기다리는 최대 시간
const WAIT_MS = 4000;

export function highlightState(blockIds: string[]): Record<string, string[]> {
  return { [STATE_KEY]: blockIds };
}

export function readHighlightIds(state: unknown): string[] {
  if (typeof state !== "object" || state === null) return [];
  const ids = (state as Record<string, unknown>)[STATE_KEY];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && id !== "") : [];
}

// 바뀐 블록의 내용 부분을 본문 순서대로 (하위 블록을 빼고 그 블록 줄만 칠하려고 내용 요소를 고름)
export function findChangedBlocks(root: ParentNode, blockIds: string[]): HTMLElement[] {
  const wanted = new Set(blockIds);
  return [...root.querySelectorAll<HTMLElement>(".bn-block-outer[data-id]")]
    .filter((outer) => wanted.has(outer.dataset.id ?? ""))
    .map((outer) => outer.querySelector<HTMLElement>(":scope > .bn-block > .bn-block-content"))
    .filter((content): content is HTMLElement => content !== null);
}

// 잠깐 배경을 칠했다가 서서히 지움 (편집기 DOM 속성은 건드리지 않도록 Web Animations로만 표시)
export function flashBlocks(blocks: HTMLElement[]): void {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--mantine-color-yellow-light").trim()
    || "rgba(250, 176, 5, 0.15)";
  for (const block of blocks) {
    if (typeof block.animate !== "function") continue;
    block.animate(
      [{ backgroundColor: color }, { backgroundColor: color, offset: 0.6 }, { backgroundColor: "transparent" }],
      { duration: FLASH_MS, easing: "ease-out" },
    );
  }
}

// 수정 알림으로 들어오면 바뀐 첫 블록으로 이동해 바뀐 블록을 잠깐 표시하고, 넘겨받은 표시는 비움
export function useChangeHighlight(rootRef: RefObject<HTMLElement | null>): void {
  const location = useLocation();
  const navigate = useNavigate();
  const key = readHighlightIds(location.state).join("\n");
  const { pathname, search, hash } = location;

  useEffect(() => {
    if (!key) return;
    const blockIds = key.split("\n");
    const started = performance.now();
    const pending = { frame: 0 };
    const finish = () => navigate({ pathname, search, hash }, { replace: true, state: null });
    const tick = () => {
      const blocks = rootRef.current ? findChangedBlocks(rootRef.current, blockIds) : [];
      if (blocks.length > 0) {
        blocks[0].scrollIntoView?.({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
        flashBlocks(blocks);
        finish();
        return;
      }
      // 바뀐 블록이 이미 지워졌으면 표시 없이 평소처럼 둠
      if (performance.now() - started > WAIT_MS) {
        finish();
        return;
      }
      pending.frame = requestAnimationFrame(tick);
    };
    pending.frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(pending.frame);
  }, [key, pathname, search, hash, navigate, rootRef]);
}
