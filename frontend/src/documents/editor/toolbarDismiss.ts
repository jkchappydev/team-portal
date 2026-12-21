import { createExtension } from "@blocknote/core";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { isInFloatingUi } from "../editorEnd";

// 누르면 바로 동작하는 본문 요소: 링크·페이지 블록(링크)·체크박스·버튼·멘션 등 글이 아닌 요소
const INTERACTIVE = "a[href], button, input, label, [role='button'], [contenteditable='false']";
// 막대가 떠 있어도 바로 동작해야 하는 요소: 이미지·영상 크기 조절 손잡이 (이미지를 고르면 막대가 뜨므로 막으면 크기를 바꿀 수 없었음)
const ALWAYS_ACTIVE = ".bn-resize-handle";

// 서식 도구 막대가 떠 있는지 (글을 고르거나 이미지 등 블록을 골랐을 때)
export function isFormattingToolbarOpen(doc: Document): boolean {
  return doc.querySelector(".bn-formatting-toolbar") !== null;
}

// 도구 막대가 떠 있을 때 이 누름은 막대만 닫고 원래 동작(페이지 이동 등)은 하지 않을지
export function shouldOnlyDismiss(target: EventTarget | null, editorDom: Element, toolbarOpen: boolean): boolean {
  if (!toolbarOpen || !(target instanceof Element) || !editorDom.contains(target) || isInFloatingUi(target)) return false;
  if (target.closest(ALWAYS_ACTIVE)) return false;
  return target.closest(INTERACTIVE) !== null;
}

// 서식 도구 막대가 떠 있는 상태에서 본문의 페이지 블록·링크 등을 누르면 먼저 도구 막대만 닫음
// 예전에는 글을 고른 채 페이지 블록을 누르면 막대가 닫히기도 전에 그 페이지로 이동했음
export const toolbarDismissExtension = createExtension(({ editor }) => ({
  key: "toolbarDismiss",
  mount: ({ signal }) => {
    document.addEventListener("mousedown", (e) => {
      const view = editor.prosemirrorView;
      if (!view || e.button !== 0) return;
      if (!shouldOnlyDismiss(e.target, view.dom, isFormattingToolbarOpen(document))) return;
      e.preventDefault();
      e.stopPropagation();
      // 이어서 오는 클릭(링크 이동·체크 등)은 이번 한 번만 막음
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      document.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 1000);
      // 선택을 끝 위치 커서로 접어 도구 막대를 닫음 (블록 전체 선택이면 가까운 글 위치)
      const { selection, doc } = view.state;
      const collapsed = selection instanceof TextSelection
        ? TextSelection.create(doc, selection.to)
        : Selection.findFrom(selection.$to, 1, true) ?? Selection.findFrom(selection.$from, -1, true);
      if (collapsed) view.dispatch(view.state.tr.setSelection(collapsed));
    }, { capture: true, signal });
  },
}));
