// 끌어서 옮기는 동안 포인터가 스크롤 영역 위·아래 가장자리에 오면 그쪽으로 스크롤
// 브라우저 기본 자동 스크롤은 위쪽이 고정 상단 바에 가려 동작하지 않고, Windows에서는 끄는 동안 휠도 먹지 않음
// 본문 블록·사이드바 트리·표 줄 등 HTML 끌어 놓기를 쓰는 모든 화면에 공통으로 적용

// 가장자리에서 이 거리 안이면 스크롤 시작
export const EDGE_ZONE = 72;
// 가장자리에 닿거나 넘었을 때 한 프레임 스크롤 양
export const MAX_SPEED = 22;
// 본문 블록을 마우스로 직접 끄는 중 표시 (기본 끌어 놓기가 아니라 dragover 대신 mousemove로 위치를 받음)
export const POINTER_DRAG_ATTR = "data-pointer-block-drag";
// 이 시간 동안 dragover가 없으면 끌기가 끝난 것으로 봄 (창 밖으로 나가 dragend가 늦는 경우 대비)
const IDLE_MS = 200;

// 보이는 구간 [top, bottom] 안 위치에 따른 한 프레임 스크롤 양 (위로는 음수, 아래로는 양수, 가장자리일수록 빠름)
export function edgeSpeed(y: number, top: number, bottom: number): number {
  if (bottom - top < EDGE_ZONE * 2) return 0;
  if (y < top + EDGE_ZONE) {
    const depth = Math.min(1, (top + EDGE_ZONE - y) / EDGE_ZONE);
    return -Math.ceil(MAX_SPEED * depth * depth);
  }
  if (y > bottom - EDGE_ZONE) {
    const depth = Math.min(1, (y - (bottom - EDGE_ZONE)) / EDGE_ZONE);
    return Math.ceil(MAX_SPEED * depth * depth);
  }
  return 0;
}

function isScrollable(el: Element): boolean {
  const { overflowY } = getComputedStyle(el);
  return (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") && el.scrollHeight > el.clientHeight + 1;
}

// 고정 상단 바 아래가 창 스크롤의 보이는 위 끝
function headerBottom(doc: Document): number {
  const header = doc.querySelector(".mantine-AppShell-header");
  return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
}

// 포인터 아래 요소부터 바깥으로 스크롤할 수 있는 영역과 그 보이는 위·아래 끝 (마지막은 창 스크롤)
function scrollersAt(doc: Document, x: number, y: number): { el: Element; top: number; bottom: number }[] {
  const viewTop = headerBottom(doc);
  const viewBottom = doc.defaultView?.innerHeight ?? 0;
  const list: { el: Element; top: number; bottom: number }[] = [];
  const root = doc.scrollingElement ?? doc.documentElement;
  for (let el = doc.elementFromPoint(x, y); el && el !== root && el !== doc.body; el = el.parentElement) {
    if (isScrollable(el)) {
      const rect = el.getBoundingClientRect();
      list.push({ el, top: Math.max(rect.top, viewTop), bottom: Math.min(rect.bottom, viewBottom) });
    }
  }
  list.push({ el: root, top: viewTop, bottom: viewBottom });
  return list;
}

// 그 방향으로 더 스크롤할 수 있는지
function canScroll(el: Element, speed: number): boolean {
  return speed < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
}

// 이번 프레임에 스크롤할 영역과 양 (안쪽 영역이 끝까지 갔으면 바깥 영역)
export function pickScroll(doc: Document, x: number, y: number): { el: Element; speed: number } | null {
  for (const scroller of scrollersAt(doc, x, y)) {
    const speed = edgeSpeed(y, scroller.top, scroller.bottom);
    if (speed !== 0 && canScroll(scroller.el, speed)) return { el: scroller.el, speed };
  }
  return null;
}

// 앱 전체에 한 번 설치, 반환 함수로 해제
export function installDragAutoScroll(win: Window = window): () => void {
  const doc = win.document;
  const pointer = { x: 0, y: 0, at: 0, frame: 0, active: false };

  const stop = () => {
    pointer.active = false;
    win.cancelAnimationFrame(pointer.frame);
  };
  const tick = () => {
    // 마우스로 직접 끄는 동안은 마우스가 멈춰 있어도 계속 (기본 끌기는 멈춰 있어도 dragover가 계속 옴)
    const pointerDragging = doc.documentElement.hasAttribute(POINTER_DRAG_ATTR);
    if (!pointer.active || (!pointerDragging && performance.now() - pointer.at > IDLE_MS)) {
      stop();
      return;
    }
    const target = pickScroll(doc, pointer.x, pointer.y);
    if (target) target.el.scrollTop += target.speed;
    pointer.frame = win.requestAnimationFrame(tick);
  };
  const onDragOver = (event: DragEvent | MouseEvent) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.at = performance.now();
    if (!pointer.active) {
      pointer.active = true;
      pointer.frame = win.requestAnimationFrame(tick);
    }
  };

  const onMouseMove = (event: MouseEvent) => {
    if (doc.documentElement.hasAttribute(POINTER_DRAG_ATTR)) onDragOver(event);
  };
  const onMouseUp = () => {
    if (pointer.active) stop();
  };

  // 다른 곳에서 dragover를 멈춰도 위치를 받도록 캡처 단계에서 들음
  win.addEventListener("dragover", onDragOver, true);
  win.addEventListener("mousemove", onMouseMove, true);
  win.addEventListener("mouseup", onMouseUp, true);
  win.addEventListener("drop", stop, true);
  win.addEventListener("dragend", stop, true);
  return () => {
    stop();
    win.removeEventListener("dragover", onDragOver, true);
    win.removeEventListener("mousemove", onMouseMove, true);
    win.removeEventListener("mouseup", onMouseUp, true);
    win.removeEventListener("drop", stop, true);
    win.removeEventListener("dragend", stop, true);
  };
}
