import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";

// 글자가 칸보다 길어 "…"로 잘렸는지 (요소 자신이나 안쪽 글자 칸 중 하나라도 넘치면 잘린 것으로 봄)
function isTruncated(el: HTMLElement): boolean {
  if (el.scrollWidth > el.clientWidth) return true;
  return Array.from(el.querySelectorAll<HTMLElement>("*")).some((child) => child.scrollWidth > child.clientWidth);
}

// 잘린 글자에 마우스를 올렸을 때만 전체 글자 툴팁을 여는 상태와 이벤트
// (Mantine 툴팁은 자기 마우스 처리가 먼저 돌아 disabled 전환으로는 열리지 않으므로 opened를 직접 제어)
export function useOverflowTooltip(delay = 400) {
  const [opened, setOpened] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return {
    opened,
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      if (!isTruncated(event.currentTarget)) return;
      clear();
      timer.current = setTimeout(() => setOpened(true), delay);
    },
    onMouseLeave: () => {
      clear();
      setOpened(false);
    },
  };
}
