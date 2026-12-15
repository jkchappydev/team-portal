import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

// 눌러서 먼저 선택으로 보이는 항목 (주소가 바뀌어 실제로 선택되거나 취소될 때까지)
export const SELECTING_ATTR = "data-nav-selecting";
// 목록에 눌러 둔 항목이 있는 동안 표시 (index.css가 지금 선택된 항목의 선택 면을 먼저 흐리게 함)
export const SWITCHING_ATTR = "data-nav-switching";

// 사이드바 메뉴 선택을 누르는 순간 바로 바꿔 보이게 함 (선택 면 자체는 각 줄의 ::before, 나타나고 사라지는 것은 CSS 전환)
// container: 항목들을 담는 요소, activeSelector: 주소 기준으로 지금 선택된 항목
// key: 선택이 바뀌었음을 알리는 값 (주소 등), pressSelector: 눌러서 화면을 옮기는 항목
// 새 화면을 그리는 일과 무관하게 속성만 바꾸므로 본문 로딩·등장 애니메이션과 서로 기다리지 않음
export function useNavSelection(container: RefObject<HTMLElement | null>, activeSelector: string, key: string,
  pressSelector: string) {
  // 눌러서 먼저 선택으로 보이는 항목 (한 개만, 빠르게 연달아 누르면 마지막 항목으로 넘어감)
  const selecting = useRef<HTMLElement | null>(null);
  const setSelecting = (item: HTMLElement | null) => {
    if (selecting.current === item) return;
    selecting.current?.removeAttribute(SELECTING_ATTR);
    selecting.current = item;
    item?.setAttribute(SELECTING_ATTR, "");
    const list = container.current;
    if (!list) return;
    if (item) list.setAttribute(SWITCHING_ATTR, "");
    else list.removeAttribute(SWITCHING_ATTR);
  };
  const setSelectingRef = useRef(setSelecting);
  useLayoutEffect(() => {
    setSelectingRef.current = setSelecting;
  });

  // 주소가 바뀌어 눌러 둔 항목이 실제로 선택되면(또는 목록에서 사라지면) 대기 표시를 풂
  // 앞서 누른 화면이 늦게 반영되는 동안 다른 항목을 이미 눌렀다면 그 항목을 그대로 선택으로 둠 (앞 항목으로 되돌아가 깜박이지 않게)
  useLayoutEffect(() => {
    const list = container.current;
    const waiting = selecting.current;
    if (waiting && (!list?.contains(waiting) || waiting.matches(activeSelector))) setSelectingRef.current(null);
  }, [key, container, activeSelector]);

  useEffect(() => {
    const list = container.current;
    if (!list) return;
    let pressed: HTMLElement | null = null;
    const stopListening = () => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      list.removeEventListener("dragstart", release, true);
    };
    // 항목 위에서 손을 떼면 클릭으로 화면이 바뀌어 그대로 이어지고, 끌기·취소·다른 곳에서 손을 떼면 원래 선택으로 돌아감
    function release(event: Event) {
      const item = pressed;
      pressed = null;
      stopListening();
      if (!item) return;
      const target = event.target as Node | null;
      const clicked = event.type === "pointerup" && !!target && item.contains(target);
      if (!clicked) setSelectingRef.current(null);
    }
    // 누른 항목에서 마우스가 벗어나면 대기 표시를 풂 (화면 이동이 막혀 선택이 바뀌지 않은 경우)
    const onPointerOut = (event: PointerEvent) => {
      const item = selecting.current;
      if (!item || pressed === item) return;
      const from = event.target as Node | null;
      const to = event.relatedTarget as Node | null;
      if (from && item.contains(from) && !(to && item.contains(to))) setSelectingRef.current(null);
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
      // 이미 선택된 항목은 그대로
      setSelectingRef.current(item.matches(activeSelector) ? null : item);
      window.addEventListener("pointerup", release, true);
      window.addEventListener("pointercancel", release, true);
      list.addEventListener("dragstart", release, true);
    };
    list.addEventListener("pointerdown", onPointerDown);
    list.addEventListener("pointerout", onPointerOut);
    return () => {
      list.removeEventListener("pointerdown", onPointerDown);
      list.removeEventListener("pointerout", onPointerOut);
      stopListening();
      setSelectingRef.current(null);
    };
  }, [container, pressSelector, activeSelector]);
}
