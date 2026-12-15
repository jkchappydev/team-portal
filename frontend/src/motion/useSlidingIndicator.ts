import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { MOTION_EASE_CSS, NAV_MOTION, reducedMotion } from "./motion";

// 눌러서 선택 표시가 먼저 출발했지만 아직 선택되지 않은 항목 표시 (index.css가 선택된 항목처럼 hover 바탕·떠오름을 끔)
export const PENDING_ATTR = "data-indicator-pending";

// 이동 시간·곡선 (화면 전환 공통 값과 감속 곡선)
const DURATION_MS = NAV_MOTION.indicatorMs;
const EASE = MOTION_EASE_CSS;
const TRANSITION = `transform ${DURATION_MS}ms ${EASE}, width ${DURATION_MS}ms ${EASE}, height ${DURATION_MS}ms ${EASE}`;

// 목록 기준 항목 위치 (변형 중인 애니메이션의 영향을 받지 않게 offset 값으로 계산)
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

// 목록 안에서 선택된 항목 뒤를 따라 미끄러지는 선택 표시 (사이드바 메뉴·서버 고르기 공통)
// container: 선택 표시와 항목들을 담는 position: relative 요소, activeSelector: 지금 선택된 항목
// key: 선택·구성이 바뀌었음을 알리는 값 (바뀔 때마다 새 위치로 이동)
// pressSelector: 누르는 순간 미리 옮길 항목 (새 화면을 그리기 전에 표시가 먼저 출발하게)
// 이동은 CSS transition(transform)이라 새 화면을 그리느라 바쁜 동안에도 끊기지 않음
export function useSlidingIndicator(container: RefObject<HTMLElement | null>, activeSelector: string, key: string,
  pressSelector?: string) {
  const indicator = useRef<HTMLSpanElement>(null);
  const placedOn = useRef<HTMLElement | null>(null);
  const movingUntil = useRef(0);
  // 눌러서 선택 표시를 먼저 옮긴 항목 (선택이 반영되거나 취소될 때까지 한 개만 유지, 빠르게 연달아 누르면 마지막 항목으로 넘어감)
  const pending = useRef<HTMLElement | null>(null);
  const setPending = (item: HTMLElement | null) => {
    if (pending.current === item) return;
    pending.current?.removeAttribute(PENDING_ATTR);
    pending.current = item;
    item?.setAttribute(PENDING_ATTR, "");
  };
  const setPendingRef = useRef(setPending);

  const place = (animate: boolean, target?: HTMLElement | null) => {
    const list = container.current;
    const mark = indicator.current;
    if (!list || !mark) return;
    const active = target ?? list.querySelector<HTMLElement>(activeSelector);
    if (!active) {
      mark.style.visibility = "hidden";
      placedOn.current = null;
      return;
    }
    const { x, y } = offsetWithin(active, list);
    // 처음 자리 잡기·동작 줄이기 설정은 이동 없이 바로
    const instant = !animate || !placedOn.current || reducedMotion();
    if (instant) {
      mark.style.transition = "none";
    } else {
      mark.style.transition = TRANSITION;
      if (placedOn.current !== active) movingUntil.current = performance.now() + DURATION_MS;
    }
    mark.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    mark.style.width = `${active.offsetWidth}px`;
    mark.style.height = `${active.offsetHeight}px`;
    mark.style.visibility = "visible";
    if (instant) {
      // 바로 옮긴 값을 먼저 확정한 뒤 다음 이동부터 다시 미끄러지게
      void mark.offsetWidth;
      mark.style.transition = "";
      movingUntil.current = 0;
    }
    placedOn.current = active;
  };
  const placeRef = useRef(place);
  useLayoutEffect(() => {
    placeRef.current = place;
    setPendingRef.current = setPending;
  });

  // 선택이 바뀌면 새 자리로 이동. 누른 항목이 선택되면 대기 표시를 풀고,
  // 앞서 누른 항목의 선택이 늦게 반영되는 동안 다른 항목을 이미 눌렀다면 표시는 그 항목에 그대로 둠 (되돌아갔다 다시 오지 않게)
  useLayoutEffect(() => {
    const list = container.current;
    const waiting = pending.current;
    if (waiting && (!list?.contains(waiting) || waiting.matches(activeSelector))) setPendingRef.current(null);
    placeRef.current(true, pending.current);
  }, [key, container, activeSelector]);

  // 창 크기·접기 등으로 줄 위치가 바뀌면 따라감 (미끄러지는 중이면 계속 미끄러지며, 아니면 바로)
  useEffect(() => {
    const list = container.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const current = placedOn.current;
      if (current && list.contains(current)) placeRef.current(performance.now() < movingUntil.current, current);
      else placeRef.current(false);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [container]);

  // 누르는 순간 표시를 먼저 출발시킴 (화면 이동은 손을 뗀 클릭에서 일어나므로, 새 화면 커밋보다 먼저 미끄러지기 시작)
  // 항목 위에서 손을 떼면 클릭으로 화면이 바뀌어 그대로 이어지고, 끌기·취소·다른 곳에서 손을 떼면 실제 선택 자리로 돌아감
  useEffect(() => {
    const list = container.current;
    if (!list || !pressSelector) return;
    let pressed: HTMLElement | null = null;
    const release = (event: Event) => {
      const item = pressed;
      pressed = null;
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      list.removeEventListener("dragstart", release, true);
      if (!item) return;
      const target = event.target as Node | null;
      const clicked = event.type === "pointerup" && !!target && item.contains(target);
      if (!clicked) {
        setPendingRef.current(null);
        placeRef.current(true);
      }
    };
    // 누른 항목에서 마우스가 벗어나면 대기 표시를 풂 (화면 이동이 막혀 선택이 바뀌지 않은 경우 다시 올렸을 때 hover가 정상으로 보이게)
    const onPointerOut = (event: PointerEvent) => {
      const item = pending.current;
      if (!item || pressed === item) return;
      const to = event.relatedTarget as Node | null;
      if ((event.target as Node) && item.contains(event.target as Node) && !(to && item.contains(to))) setPendingRef.current(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const target = event.target as Element | null;
      const item = target?.closest<HTMLElement>(pressSelector);
      if (!target || !item || !list.contains(item)) return;
      // 항목 안의 작은 버튼(더 보기·추가·펼치기 등)은 화면 이동이 아니므로 제외
      const inner = target.closest("button, [role=\"button\"]");
      if (inner && inner !== item && item.contains(inner)) return;
      pressed = item;
      // 이미 선택된 항목은 대기 표시 없이 그대로
      setPendingRef.current(item.matches(activeSelector) ? null : item);
      placeRef.current(true, item);
      window.addEventListener("pointerup", release, true);
      window.addEventListener("pointercancel", release, true);
      list.addEventListener("dragstart", release, true);
    };
    list.addEventListener("pointerdown", onPointerDown);
    list.addEventListener("pointerout", onPointerOut);
    return () => {
      list.removeEventListener("pointerdown", onPointerDown);
      list.removeEventListener("pointerout", onPointerOut);
      setPendingRef.current(null);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      list.removeEventListener("dragstart", release, true);
    };
  }, [container, pressSelector, activeSelector]);

  return indicator;
}
