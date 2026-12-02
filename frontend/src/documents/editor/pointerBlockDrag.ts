import { createExtension } from "@blocknote/core";
import { SideMenuExtension } from "@blocknote/core/extensions";
import { Selection } from "@tiptap/pm/state";
import { blockContentOf, dropTargetAt, markDropInto, moveBlocks, requestMoveIntoPage, withMarqueeBlocks } from "./blockDrop";
import type { DropTarget } from "./blockDrop";
import { marqueeSelection } from "./blockMarquee";
import { POINTER_DRAG_ATTR } from "../../layout/dragAutoScroll";

// 블록 손잡이(⠿) 끌기를 브라우저 기본 끌어 놓기 대신 마우스 움직임으로 직접 처리
// 기본 끌어 놓기는 Windows 브라우저가 끄는 동안 휠 입력을 페이지에 주지 않아, 노션처럼 끌면서 휠로 스크롤할 수 없었음
// 놓을 자리 계산·옮기기는 기존 노션식 계산(blockDrop)을 그대로 사용

const HANDLE = ".bn-side-menu [draggable='true']";
// 노션처럼 손잡이 없이 그림 자체를 끌어도 그 블록을 옮김 (이미지 블록의 그림)
// 그림을 누른 뒤 이만큼(px) 움직여야 끌기로 봄 (살짝 흔들린 클릭은 그대로 클릭)
const DRAG_THRESHOLD = 4;
const MEDIA = ".bn-block-content[data-content-type='image'] img";

export function isPointerBlockDragging(doc: Document = document): boolean {
  return doc.documentElement.hasAttribute(POINTER_DRAG_ATTR);
}

// 놓을 자리 표시선 위치 (화면 좌표): 위·아래는 가로선, 옆 놓기는 세로선, 페이지 안 넣기는 선 없음(줄 강조)
export function indicatorRect(root: Element, target: DropTarget): { left: number; top: number; width: number; height: number } | null {
  if (target.placement === "intoPage") return null;
  const outer = root.querySelector<HTMLElement>(`.bn-block-outer[data-id="${CSS.escape(target.blockId)}"]`);
  const content = outer ? blockContentOf(outer) : null;
  if (!outer || !content) return null;
  const box = outer.getBoundingClientRect();
  const own = content.getBoundingClientRect();
  switch (target.placement) {
    case "before":
      return { left: own.left, top: box.top - 1, width: own.width, height: 3 };
    case "after":
      return { left: own.left, top: box.bottom - 2, width: own.width, height: 3 };
    case "firstChild":
      return { left: own.left + 24, top: own.bottom - 1, width: Math.max(0, own.width - 24), height: 3 };
    case "left":
      return { left: own.left - 2, top: own.top, width: 3, height: own.height };
    case "right":
      return { left: own.right - 1, top: own.top, width: 3, height: own.height };
    default:
      return null;
  }
}

export const pointerBlockDragExtension = createExtension(({ editor }) => ({
  key: "pointerBlockDrag",
  mount: ({ signal }) => {
    // 손잡이에서 기본 끌기가 시작되려 하면 막고 마우스 끌기로 바꿈 (BlockNote의 끌기 시작 처리보다 먼저 받음)
    document.addEventListener("dragstart", (event) => {
      const view = editor.prosemirrorView;
      const element = event.target instanceof Element ? event.target : null;
      if (!view || !element) return;
      if (!element.closest(HANDLE)) return;
      const id = editor.getExtension(SideMenuExtension)?.store.state?.block?.id;
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      start(view, withMarqueeBlocks([id], marqueeSelection(editor)), event.clientX, event.clientY);
    }, { capture: true, signal });

    // 그림은 BlockNote가 draggable=false로 두어 끌기 이벤트가 없으므로, 그림을 누른 채 조금 움직이면 블록 끌기로 시작
    // (움직이지 않고 떼면 평소처럼 그림 선택·도구 막대)
    document.addEventListener("mousedown", (event) => {
      const view = editor.prosemirrorView;
      const element = event.target instanceof Element ? event.target : null;
      if (!view || event.button !== 0 || !editor.isEditable || !element?.matches(MEDIA) || !view.dom.contains(element)) return;
      const id = element.closest<HTMLElement>(".bn-block-outer[data-id]")?.dataset.id;
      if (!id) return;
      const doc = view.dom.ownerDocument;
      const from = { x: event.clientX, y: event.clientY };
      const cleanup = () => {
        doc.removeEventListener("mousemove", onMove, true);
        doc.removeEventListener("mouseup", cleanup, true);
      };
      const onMove = (e: MouseEvent) => {
        if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < DRAG_THRESHOLD) return;
        cleanup();
        e.preventDefault();
        doc.getSelection()?.removeAllRanges();
        start(view, withMarqueeBlocks([id], marqueeSelection(editor)), e.clientX, e.clientY);
      };
      doc.addEventListener("mousemove", onMove, true);
      doc.addEventListener("mouseup", cleanup, true);
    }, { capture: true, signal });

    function start(view: NonNullable<typeof editor.prosemirrorView>, ids: string[], x: number, y: number) {
      const doc = view.dom.ownerDocument;
      const root = doc.documentElement;
      const pointer = { x, y };
      let target: DropTarget | null = null;

      // 끄는 블록 미리보기 (흐리게): 노션처럼 잡은 자리 그대로 블록 크기로 따라다님 (커서가 블록의 잡은 지점에 계속 붙어 있음)
      const ghost = doc.createElement("div");
      ghost.className = "block-drag-ghost";
      let origin: DOMRect | null = null;
      ids.forEach((id) => {
        const outer = view.dom.querySelector(`.bn-block-outer[data-id="${CSS.escape(id)}"]`);
        const content = outer && blockContentOf(outer);
        if (!content) return;
        origin ??= content.getBoundingClientRect();
        ghost.appendChild(content.cloneNode(true));
      });
      // 잡은 지점과 블록 왼쪽 위의 거리 (손잡이로 잡으면 블록 왼쪽 바깥이라 블록이 원래 자리에서 시작)
      const grab = origin ? { x: x - (origin as DOMRect).left, y: y - (origin as DOMRect).top } : { x: -12, y: -8 };
      if (origin) ghost.style.width = `${(origin as DOMRect).width}px`;
      const line = doc.createElement("div");
      line.className = "block-drop-line";
      doc.body.append(ghost, line);
      root.setAttribute(POINTER_DRAG_ATTR, "");
      ids.forEach((id) => view.dom.querySelector(`.bn-block-outer[data-id="${CSS.escape(id)}"]`)?.setAttribute("data-pointer-dragged", ""));

      const update = () => {
        ghost.style.transform = `translate(${pointer.x - grab.x}px, ${pointer.y - grab.y}px)`;
        target = dropTargetAt(editor, view, ids, pointer.x, pointer.y);
        markDropInto(view.dom, target?.placement === "intoPage" ? target.blockId : null);
        const rect = target && indicatorRect(view.dom, target);
        line.style.display = rect ? "block" : "none";
        if (rect) Object.assign(line.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
      };
      const onMove = (e: MouseEvent) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        e.preventDefault();
        update();
      };
      // 휠·자동 스크롤로 화면이 움직이면 마우스가 그대로여도 놓을 자리를 다시 계산
      const onScroll = () => update();
      const finish = (drop: boolean) => {
        doc.removeEventListener("mousemove", onMove, true);
        doc.removeEventListener("mouseup", onUp, true);
        doc.removeEventListener("keydown", onKey, true);
        doc.defaultView?.removeEventListener("scroll", onScroll, true);
        doc.defaultView?.removeEventListener("blur", onCancel);
        ghost.remove();
        line.remove();
        root.removeAttribute(POINTER_DRAG_ATTR);
        view.dom.querySelectorAll("[data-pointer-dragged]").forEach((el) => el.removeAttribute("data-pointer-dragged"));
        markDropInto(view.dom, null);
        if (!drop || !target) return;
        if (target.placement === "intoPage") requestMoveIntoPage(editor, view, ids, target.blockId);
        else moveBlocks(editor, ids, target);
        // 옮긴 뒤 노션처럼 선택 표시와 커서를 풂
        view.dispatch(view.state.tr.setSelection(Selection.near(view.state.selection.$from)));
        view.dom.blur();
        doc.getSelection()?.removeAllRanges();
      };
      const onUp = (e: MouseEvent) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        update();
        finish(true);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        finish(false);
      };
      const onCancel = () => finish(false);

      doc.addEventListener("mousemove", onMove, true);
      doc.addEventListener("mouseup", onUp, true);
      doc.addEventListener("keydown", onKey, true);
      doc.defaultView?.addEventListener("scroll", onScroll, { capture: true, passive: true });
      doc.defaultView?.addEventListener("blur", onCancel);
      update();
    }
  },
}));
