import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { MOTION_EASE_CSS, reducedMotion } from "./motion";
import { useNavSelection } from "./useNavSelection";

// 이동 시간: 바로 옆 메뉴는 짧게, 멀리 떨어진 메뉴는 조금 길게 (거리의 제곱근에 비례해 늘다가 상한에서 멈춤)
const MIN_MS = 220;
const MAX_MS = 420;
export function slideDurationMs(distance: number): number {
  return Math.round(Math.min(MAX_MS, Math.max(MIN_MS, 170 + Math.sqrt(Math.abs(distance)) * 12)));
}

// 목록 기준 항목 위치 (떠오름·눌림 등 변형 중인 값의 영향을 받지 않게 offset 값으로 계산)
function offsetWithin(element: HTMLElement, container: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== container) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  if (node === container) return { x, y };
  // 목록이 기준 요소가 아니면 화면 위치 차이로 계산
  const a = element.getBoundingClientRect();
  const b = container.getBoundingClientRect();
  return { x: a.left - b.left + container.scrollLeft, y: a.top - b.top + container.scrollTop };
}

// 지금 화면에 그려진 선택 면 위치 (이동 중이면 이동 중인 자리, 계산할 수 없으면 null)
function shownPosition(mark: HTMLElement): { x: number; y: number } | null {
  const value = getComputedStyle(mark).transform;
  if (!value || value === "none" || typeof DOMMatrixReadOnly === "undefined") return null;
  const matrix = new DOMMatrixReadOnly(value);
  return { x: matrix.m41, y: matrix.m42 };
}

// 사이드바 선택 면: 메뉴 줄 뒤에 놓인 한 장의 면이 선택된 줄로 미끄러짐
// - 이동은 transform 하나만 CSS 전환으로 바꿔 합성 단계에서 돌아감 (본문 렌더링·데이터 조회로 바빠도 프레임이 끊기지 않음)
// - 크기는 줄마다 거의 같아 바로 맞추고, 다를 때만 같은 시간으로 함께 바뀜
// - 누르는 순간(useNavSelection) 출발하고, 이동 중에 다른 메뉴를 누르면 지금 그려진 자리에서 새 메뉴로 이어 감
// container: position: relative 목록, activeSelector: 주소 기준 선택된 줄, key: 선택·구성이 바뀌었음을 알리는 값
// pressSelector: 누르면 화면을 옮기는 줄
export function useSlidingIndicator(container: RefObject<HTMLElement | null>, activeSelector: string, key: string,
  pressSelector: string) {
  const indicator = useRef<HTMLSpanElement>(null);
  // 지금 선택 면이 가 있는(또는 가는 중인) 줄과 도착 예정 시각
  const placedOn = useRef<HTMLElement | null>(null);
  const movingUntil = useRef(0);
  // 눌러서 먼저 선택으로 보이는 줄 (없으면 주소 기준 선택 줄)
  const selecting = useRef<HTMLElement | null>(null);

  const place = (animate: boolean) => {
    const list = container.current;
    const mark = indicator.current;
    if (!list || !mark) return;
    const target = selecting.current && list.contains(selecting.current)
      ? selecting.current
      : list.querySelector<HTMLElement>(activeSelector);
    if (!target) {
      mark.style.visibility = "hidden";
      placedOn.current = null;
      return;
    }
    const { x, y } = offsetWithin(target, list);
    const width = target.offsetWidth;
    const height = target.offsetHeight;
    // 접힌 서랍처럼 보이지 않는 목록은 다시 보일 때(ResizeObserver) 자리를 잡음
    if (width === 0 && height === 0) return;
    const instant = !animate || !placedOn.current || reducedMotion();
    const style = mark.style;
    if (instant) {
      style.transition = "none";
      movingUntil.current = 0;
    } else {
      const from = shownPosition(mark) ?? { x, y };
      const ms = slideDurationMs(Math.hypot(x - from.x, y - from.y));
      // 크기가 그대로면 transform만 전환해 레이아웃·다시 그리기 없이 합성만으로 움직임
      const resize = style.width !== `${width}px` || style.height !== `${height}px`;
      style.transition = resize
        ? `transform ${ms}ms ${MOTION_EASE_CSS}, width ${ms}ms ${MOTION_EASE_CSS}, height ${ms}ms ${MOTION_EASE_CSS}`
        : `transform ${ms}ms ${MOTION_EASE_CSS}`;
      if (placedOn.current !== target) movingUntil.current = performance.now() + ms;
    }
    style.transform = `translate3d(${x}px, ${y}px, 0)`;
    style.width = `${width}px`;
    style.height = `${height}px`;
    if (placedOn.current !== target) style.borderRadius = getComputedStyle(target).borderRadius;
    style.visibility = "visible";
    if (instant) {
      // 바로 옮긴 값을 먼저 확정한 뒤 다음 이동부터 다시 미끄러지게
      void mark.offsetWidth;
      style.transition = "";
    }
    placedOn.current = target;
  };
  const placeRef = useRef(place);
  useLayoutEffect(() => {
    placeRef.current = place;
  });

  // 누르는 순간·취소될 때 바로 이동 (새 화면 커밋을 기다리지 않음)
  useNavSelection(container, activeSelector, key, pressSelector, (item) => {
    selecting.current = item;
    placeRef.current(true);
  });

  // 주소·목록 구성이 바뀌면 선택된 줄로 이동 (이미 가 있거나 가는 중이면 그대로 이어 감)
  useLayoutEffect(() => {
    placeRef.current(true);
  }, [key]);

  // 창 크기·접기·목록 변화로 줄 위치가 바뀌면 따라감 (미끄러지는 중이면 계속 미끄러지고, 아니면 바로)
  useEffect(() => {
    const list = container.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => placeRef.current(performance.now() < movingUntil.current));
    observer.observe(list);
    return () => observer.disconnect();
  }, [container]);

  return indicator;
}
