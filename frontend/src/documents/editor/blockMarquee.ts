import { createExtension } from "@blocknote/core";
import type { BlockNoteEditor } from "@blocknote/core";
import { Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { BLOCKS_CUT_EVENT, clearPageCut } from "./pagePaste";
import { SideMenuExtension } from "@blocknote/core/extensions";
import type { Node as PMNode } from "@tiptap/pm/model";

type AnyEditor = BlockNoteEditor<any, any, any>;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// 끌어서 고를 수 있는 블록 (화면 위치와 하위 블록)
export interface MarqueeBlock {
  id: string;
  rect: Rect;
  // 하위 블록 묶음의 위 끝 (하위 블록이 없으면 undefined)
  childrenTop?: number;
  children: MarqueeBlock[];
}

const intersects = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// 노션처럼 사각형에 걸린 블록 중 가장 바깥 블록을 고름
// 사각형이 한 블록(콜아웃 등)의 하위 블록 영역 안에만 있으면 그 안의 줄들을 고름
export function pickMarqueeBlocks(blocks: MarqueeBlock[], marquee: Rect): string[] {
  const hit = blocks.filter((block) => intersects(block.rect, marquee));
  if (hit.length === 1) {
    const [only] = hit;
    if (only.childrenTop !== undefined && marquee.top >= only.childrenTop && marquee.bottom <= only.rect.bottom) {
      const inner = pickMarqueeBlocks(only.children, marquee);
      if (inner.length > 0) return inner;
    }
  }
  return hit.map((block) => block.id);
}

// 하위 블록 묶음 위치: 보통 블록은 바로 아래, 토글은 내용과 함께 .bn-toggle-frame > .bn-toggle-slot 안에 한 겹 더 들어 있음
const GROUP_PATHS = [":scope > .bn-block-group", ":scope > .bn-toggle-frame > .bn-toggle-slot > .bn-block-group"];
// 묶음 안의 블록: 보통 블록은 .bn-block-outer로 감싸고, 열 묶음(.bn-column-list)은 감싸지 않고 바로 놓임
const CHILD_BLOCKS = GROUP_PATHS
  .flatMap((group) => [`${group} > .bn-block-outer > .bn-block[data-id]`, `${group} > .bn-column-list[data-id]`])
  .join(", ");
// 열 묶음 안의 블록 (열마다 위에서 아래로)
const COLUMN_BLOCKS = ":scope > .bn-column > .bn-column-slot > .bn-block-outer > .bn-block[data-id]";

// 편집 영역의 블록 트리를 화면 위치와 함께 읽음 (열 묶음과 토글 안 블록 포함)
export function readMarqueeBlocks(container: Element): MarqueeBlock[] {
  const columnList = container.classList.contains("bn-column-list");
  const elements = container.querySelectorAll<HTMLElement>(columnList ? COLUMN_BLOCKS : CHILD_BLOCKS);
  return Array.from(elements).flatMap((element) => {
    const rect = element.getBoundingClientRect();
    if (rect.height === 0) return [];
    // 열 묶음은 자기 글줄이 없어 전체가 하위 블록 영역
    const group = element.classList.contains("bn-column-list") ? element : element.querySelector(GROUP_PATHS.join(", "));
    const groupRect = group?.getBoundingClientRect();
    return [{
      id: element.dataset.id!,
      rect,
      childrenTop: groupRect && groupRect.height > 0 ? groupRect.top : undefined,
      children: readMarqueeBlocks(element),
    }];
  });
}

// 블록 id의 문서 위치 (블록 앞·뒤)
function blockRange(doc: PMNode, id: string): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.isInGroup("bnBlock") && node.attrs.id === id) {
      found = { from: pos, to: pos + node.nodeSize };
      return false;
    }
    return true;
  });
  return found;
}

// 시작하지 않는 곳: 블록 글·내용 안, 버튼·입력 칸·메뉴·손잡이·끌 수 있는 것(속성 순서 손잡이 등), 페이지 제목
const NOT_START = [
  ".bn-block-content", "button", "a", "input", "textarea", "select", "[role='menu']", "[role='dialog']",
  "[contenteditable='false']", ".bn-side-menu", ".bn-toolbar", ".bn-suggestion-menu", ".bn-table-handle",
  ".mantine-Popover-dropdown", ".mantine-Menu-dropdown", ".mantine-Input-wrapper", "[draggable='true']", ".page-title",
].join(", ");
// 고른 블록 id (편집기별): 손잡이로 끌 때 함께 옮기려고 AlignedSideMenuController가 읽음
const selections = new WeakMap<AnyEditor, string[]>();
export function marqueeSelection(editor: AnyEditor): string[] {
  return selections.get(editor) ?? [];
}

// 편집기 선택을 첫 블록 처음~마지막 블록 끝으로 잡음 (복사·여러 블록 끌기를 BlockNote 기본 처리에 맡김)
// 평소에는 잡아 두지 않음: 잡아 둔 채 글자를 치면 고른 블록 글이 지워짐
export function selectBlockRange(editor: AnyEditor, ids: string[]): void {
  const view = editor.prosemirrorView;
  const { doc } = view.state;
  const first = blockRange(doc, ids[0]);
  const last = blockRange(doc, ids[ids.length - 1]);
  if (!first || !last) return;
  view.dispatch(view.state.tr.setSelection(TextSelection.between(doc.resolve(first.from + 1), doc.resolve(last.to - 1))));
}

// 고른 블록을 클립보드로 복사 (BlockNote 복사 처리를 그대로 씀)
// 고른 뒤에는 편집기 포커스를 빼 두어 선택만 바꾸면 화면 선택이 따라오지 않고 복사도 비어 버림 → 먼저 포커스를 돌려줌
// 고른 블록을 편집기 선택에 기대지 않고 직접 클립보드에 넣음
// 예전에는 첫 블록 처음~마지막 블록 끝을 글자 선택으로 잡아 복사했는데, 페이지 블록처럼 글자가 없는 블록은 그 선택이 성립하지 않아
// 블록이 담기지 않고 화면에 그려진 아이콘·제목만 일반 글로 붙여넣어졌음
// 편집기 내부 형식(blocknote/html)이 있어 붙여넣으면 블록 그대로 들어오고, 페이지 블록은 붙여넣은 뒤 사본 페이지로 이어짐 (editor/pagePaste)
export function copyBlocks(editor: AnyEditor, ids: string[]): void {
  const blocks = ids.map((id) => editor.getBlock(id)).filter((block) => block !== undefined);
  if (blocks.length === 0) return;
  const write = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.preventDefault();
    // 편집기 자체 복사 처리가 이어서 클립보드를 덮어쓰지 않게 막음
    event.stopImmediatePropagation();
    event.clipboardData.setData("blocknote/html", editor.blocksToFullHTML(blocks));
    event.clipboardData.setData("text/html", editor.blocksToHTMLLossy(blocks));
    event.clipboardData.setData("text/plain", editor.blocksToMarkdownLossy(blocks));
  };
  document.addEventListener("copy", write, { capture: true });
  try {
    document.execCommand("copy");
  } finally {
    document.removeEventListener("copy", write, { capture: true });
  }
}

// 고른 블록에 대한 단축키 (한글 입력 상태에서는 Ctrl+C의 key가 "ㅊ"이나 "Process"로 와서 key만 보면 복사가 되다 말다 함 → 자판 위치 code로 판단)
export type MarqueeKeyAction = "delete" | "cut" | "copy" | "escape" | null;
export function marqueeKeyAction(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey">): MarqueeKeyAction {
  if (e.key === "Delete" || e.key === "Backspace" || e.code === "Delete" || e.code === "Backspace") return "delete";
  if (e.key === "Escape" || e.code === "Escape") return "escape";
  if (!e.ctrlKey && !e.metaKey) return null;
  if (e.code === "KeyX" || e.key.toLowerCase() === "x") return "cut";
  if (e.code === "KeyC" || e.key.toLowerCase() === "c") return "copy";
  return null;
}

// 복사하느라 잡은 블록 범위 선택을 첫 위치로 접음
// 남겨 두면 나중에 그 범위 안 블록 손잡이를 끌 때 BlockNote가 고르지 않은 블록까지 함께 옮김
function collapseSelection(editor: AnyEditor): void {
  const view = editor.prosemirrorView;
  view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.selection.$from)));
}

// 시작점을 본문(편집기) 기준 위치로 기억해 두고 지금 본문 위치로 화면 좌표를 되살림
// 끄는 도중 휠로 스크롤해도 시작점이 처음 누른 블록에 붙어 있어 이미 고른 블록이 빠지지 않음
export interface MarqueeAnchor {
  // 누른 곳이 본문 왼쪽·위에서 떨어진 거리
  dx: number;
  dy: number;
}

export function anchorAt(root: Pick<Rect, "left" | "top">, x: number, y: number): MarqueeAnchor {
  return { dx: x - root.left, dy: y - root.top };
}

export function marqueeRect(anchor: MarqueeAnchor, root: Pick<Rect, "left" | "top">, x: number, y: number): Rect {
  const startX = root.left + anchor.dx;
  const startY = root.top + anchor.dy;
  return { left: Math.min(startX, x), top: Math.min(startY, y), right: Math.max(startX, x), bottom: Math.max(startY, y) };
}

const SELECTED_ATTR = "data-marquee-selected";
const ACTIVE_CLASS = "block-marquee-active";
const MARQUEE_KEY = new PluginKey<string[]>("blockMarquee");

// 고른 블록 표시: 블록 노드(.bn-block-outer, 열 묶음은 .bn-column-list)에 속성을, 편집기 루트에 클래스를 붙임
// 편집기가 관리하는 표시라 블록을 다시 그려도 사라지지 않음
export const blockMarqueeExtension = createExtension(() => ({
  key: "blockMarquee",
  prosemirrorPlugins: [
    new Plugin<string[]>({
      key: MARQUEE_KEY,
      state: {
        init: () => [],
        apply: (tr, ids) => tr.getMeta(MARQUEE_KEY) ?? ids,
      },
      props: {
        decorations(state) {
          const ids = new Set(MARQUEE_KEY.getState(state));
          if (ids.size === 0) return DecorationSet.empty;
          const decorations: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.isInGroup("bnBlock") && ids.has(node.attrs.id)) {
              decorations.push(Decoration.node(pos, pos + node.nodeSize, { [SELECTED_ATTR]: "" }));
              // 고른 블록의 하위는 함께 표시되므로 더 내려가지 않음
              return false;
            }
            return true;
          });
          return DecorationSet.create(state.doc, decorations);
        },
        attributes: (state): Record<string, string> => ((MARQUEE_KEY.getState(state)?.length ?? 0) > 0 ? { class: ACTIVE_CLASS } : {}),
      },
    }),
  ],
}));
// 사각형을 그리는 동안 html에 붙임 (블록 손잡이 숨김)
const DRAGGING_CLASS = "block-marquee-dragging";
const DRAG_THRESHOLD = 4;
// 블록 손잡이(끌기 버튼)
const HANDLE = ".bn-side-menu [draggable='true']";

// 편집기 여백을 끌지 않고 누른 높이의 글 줄 (가장 안쪽 블록), 그 높이에 글 줄이 없으면 null
export function lineAt(root: Element, y: number): HTMLElement | null {
  let found: HTMLElement | null = null;
  for (const inline of root.querySelectorAll<HTMLElement>(".bn-block-content .bn-inline-content")) {
    const rect = inline.getBoundingClientRect();
    if (rect.height > 0 && y >= rect.top && y <= rect.bottom) found = inline;
  }
  return found;
}

// 글이 없는 블록(페이지·이미지·구분선 등)과 다음 블록 사이 빈 곳을 누른 경우 줄을 둘 자리
// afterId 블록 뒤에 빈 줄을 넣음, 바로 아래가 이미 빈 줄이면 emptyId 줄을 그대로 씀 (빈 줄이 쌓이지 않게)
export function gapAt(root: Element, y: number): { afterId: string; emptyId?: string } | null {
  const contents = Array.from(root.querySelectorAll<HTMLElement>(".bn-block-content"));
  for (let i = 0; i < contents.length - 1; i++) {
    const above = contents[i];
    const below = contents[i + 1];
    // 아래 블록은 글 줄 위를 기준으로 봄 (제목은 위 간격이 블록 안쪽 여백이라 그 여백도 빈 곳)
    const belowInline = below.querySelector(".bn-inline-content");
    if (above.getBoundingClientRect().bottom > y || (belowInline ?? below).getBoundingClientRect().top <= y) continue;
    if (above.querySelector(".bn-inline-content")) return null;
    const afterId = above.closest<HTMLElement>(".bn-block-outer[data-id]")?.dataset.id;
    if (!afterId) return null;
    const emptyId = below.dataset.contentType === "paragraph" && belowInline && belowInline.textContent === ""
      ? below.closest<HTMLElement>(".bn-block-outer[data-id]")?.dataset.id
      : undefined;
    return emptyId ? { afterId, emptyId } : { afterId };
  }
  return null;
}

// 노션처럼 페이지 블록·이미지 아래와 다음 블록 사이 빈 곳을 누르면 그 사이에 빈 줄을 넣고 커서를 둠
// 예전에는 다음 블록(제목 등)의 위 여백이라 눌러도 아무 일이 없어, 페이지 블록 바로 뒤에 글을 쓸 방법이 없었음
function placeCaretInGap(editor: AnyEditor, y: number): boolean {
  const view = editor.prosemirrorView;
  const gap = view && gapAt(view.dom, y);
  if (!gap || !editor.getBlock(gap.afterId)) return false;
  const id = gap.emptyId && editor.getBlock(gap.emptyId)
    ? gap.emptyId
    : editor.insertBlocks([{ type: "paragraph" }], gap.afterId, "after")[0]?.id;
  if (!id) return false;
  editor.setTextCursorPosition(id, "start");
  editor.focus();
  return true;
}

// 노션처럼 글 줄 왼쪽·오른쪽 여백을 누르면 그 줄의 가장 가까운 글자 위치에 커서를 둠
// 여백은 사각형 선택 시작점이라 누름을 막아 두어, 예전에는 링크 줄 앞 여백을 눌러도 커서가 생기지 않았음
function placeCaretNear(editor: AnyEditor, x: number, y: number): boolean {
  const view = editor.prosemirrorView;
  const line = view && lineAt(view.dom, y);
  if (!view || !line) return false;
  const rect = line.getBoundingClientRect();
  const left = Math.min(Math.max(x, rect.left + 1), rect.right - 1);
  const pos = view.posAtCoords({ left, top: y });
  if (!pos) return false;
  // 블록 경계에 떨어진 위치도 가장 가까운 글 위치로 맞춤 (그대로 쓰면 글이 없는 곳을 가리킨다는 경고)
  view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(pos.pos))));
  view.focus();
  return true;
}

// 노션처럼 블록 바깥(손잡이 왼쪽 여백 등)에서 끌면 사각형으로 여러 블록을 고름
// 고른 블록은 파랗게 표시하고 Delete·Backspace로 지움, Ctrl+C·X로 복사·잘라내기, 손잡이로 함께 끌어 옮김
// 고르는 동안은 편집기 포커스를 빼서 글자를 쳐도 아무 일 없음 (노션과 같음)
export function installBlockMarquee(editor: AnyEditor, area: HTMLElement, signal: AbortSignal): void {
  let start: MarqueeAnchor | undefined;
  // 마지막 마우스 위치 (휠 스크롤 때 이 위치로 사각형을 다시 계산)
  let pointer: { x: number; y: number } = { x: 0, y: 0 };
  let box: HTMLDivElement | undefined;
  let selected: string[] = [];
  // 고른 블록이 있는 채로 손잡이를 누른 상태
  let handlePressed = false;
  // 편집기 여백(글 영역 밖)을 눌렀는지: 끌지 않고 떼면 그 줄에 커서를 둠
  let pressedInEditor = false;
  const editorRoot = () => area.querySelector<HTMLElement>(".bn-editor");

  // 선택 표시는 편집기 decoration으로 (blockMarqueeExtension)
  // DOM에 속성을 직접 붙이면 ProseMirror가 그 구간을 다시 읽어 새로 그리면서(토글이 있으면 특히) 표시가 지워졌음
  let marked: string[] = [];
  const mark = (ids: string[]) => {
    // 편집기를 닫는 중(정리)이면 화면 객체가 없거나 이미 닫혀 있으므로 건드리지 않음
    const view = editor.prosemirrorView as (typeof editor.prosemirrorView & { isDestroyed?: boolean }) | undefined;
    if (!view || view.isDestroyed) return;
    // 같은 선택이면 다시 그리지 않음
    if (ids.length === marked.length && ids.every((id, i) => id === marked[i])) return;
    marked = ids;
    view.dispatch(view.state.tr.setMeta(MARQUEE_KEY, ids).setMeta("addToHistory", false));
  };

  const setSelected = (ids: string[]) => {
    selected = ids;
    selections.set(editor, ids);
  };

  const clear = () => {
    if (selected.length === 0) return;
    setSelected([]);
    mark([]);
  };

  const finishBox = () => {
    box?.remove();
    box = undefined;
    start = undefined;
    document.documentElement.style.removeProperty("user-select");
    document.documentElement.classList.remove(DRAGGING_CLASS);
  };

  area.addEventListener("mousedown", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    // 고른 블록이 있을 때 손잡이를 누르면 선택을 남겨 둠 (끌면 고른 블록을 함께 옮기고, 끌지 않고 떼거나 끌기가 끝나면 해제)
    // 예전에는 누르는 순간 해제해 손잡이 블록 하나만 옮겨졌고, 직전에 Ctrl+C로 잡힌 편집기 선택이 남아 있을 때만 함께 옮겨져 되다 말다 했음
    if (selected.length > 0 && e.button === 0 && target?.closest(HANDLE)) {
      handlePressed = true;
      return;
    }
    clear();
    const root = editorRoot();
    if (e.button !== 0 || !editor.isEditable || !root || !target) return;
    // 블록 안이라도 글이 없는 블록 아래 빈 곳(다음 제목의 위 여백 등)이면 여백처럼 다룸 (떼면 빈 줄을 넣음)
    if (target.closest(NOT_START) && !(root.contains(target) && !target.closest(".bn-inline-content") && gapAt(root, e.clientY))) return;
    // 노션처럼 페이지 영역 어디서든 시작 (첫 블록 위 빈 곳·속성 줄 여백·본문 아래 등)
    start = anchorAt(root.getBoundingClientRect(), e.clientX, e.clientY);
    pointer = { x: e.clientX, y: e.clientY };
    // 편집기 빈 여백을 누른 경우 글자 선택이 시작되지 않게 함
    pressedInEditor = root.contains(target);
    if (pressedInEditor) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true, signal });

  // 노션처럼 손잡이를 (끌지 않고) 누르면 그 블록을 고른 블록으로 잡음 (메뉴가 열려도 Ctrl+C·X·Delete가 블록 단위로 동작)
  // 예전에는 손잡이 메뉴로 포커스가 넘어가 Ctrl+C가 브라우저 기본 복사가 되어, 페이지 블록이 아이콘 그림(이미지)으로 붙여넣어졌음
  area.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (e.button !== 0 || !editor.isEditable || !target?.closest(HANDLE)) return;
    const id = editor.getExtension(SideMenuExtension)?.store.state?.block?.id;
    if (!id || !editor.getBlock(id)) return;
    setSelected([id]);
    mark(selected);
  }, { capture: true, signal });

  // 지금 마우스 위치까지 사각형을 그리고 걸린 블록을 고름 (본문이 스크롤돼도 시작점은 처음 누른 자리)
  const update = () => {
    const root = editorRoot();
    if (!start || !box || !root) return;
    const rect = marqueeRect(start, root.getBoundingClientRect(), pointer.x, pointer.y);
    Object.assign(box.style, {
      left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.right - rect.left}px`, height: `${rect.bottom - rect.top}px`,
    });
    setSelected(pickMarqueeBlocks(readMarqueeBlocks(root), rect));
    mark(selected);
  };

  document.addEventListener("mousemove", (e) => {
    if (!start) return;
    pointer = { x: e.clientX, y: e.clientY };
    if (!box) {
      const root = editorRoot();
      if (!root) return;
      const origin = marqueeRect(start, root.getBoundingClientRect(), e.clientX, e.clientY);
      if (Math.hypot(origin.right - origin.left, origin.bottom - origin.top) < DRAG_THRESHOLD) return;
      box = document.createElement("div");
      box.className = "block-marquee";
      document.body.appendChild(box);
      document.documentElement.style.setProperty("user-select", "none");
      document.documentElement.classList.add(DRAGGING_CLASS);
    }
    e.preventDefault();
    update();
  }, { signal });

  // 끄는 도중 휠로 스크롤하면 마우스가 그대로여도 사각형·선택을 다시 계산 (스크롤하는 요소가 무엇이든 받도록 capture)
  window.addEventListener("scroll", () => {
    if (start && box) update();
  }, { capture: true, passive: true, signal });

  // 손잡이를 누르고 끌지 않고 뗀 경우 (끌기가 시작되면 mouseup 대신 dragend가 옴)
  const releaseHandle = () => {
    if (!handlePressed) return;
    handlePressed = false;
    clear();
  };
  document.addEventListener("dragend", releaseHandle, { signal });

  document.addEventListener("mouseup", (e) => {
    releaseHandle();
    if (!start) return;
    const dragged = !!box;
    finishBox();
    if (!dragged && pressedInEditor && !placeCaretNear(editor, e.clientX, e.clientY)) placeCaretInGap(editor, e.clientY);
    pressedInEditor = false;
    // 고른 동안 글자 입력이 블록에 들어가지 않게 편집기 포커스를 뺌
    if (dragged && selected.length > 0) {
      editor.prosemirrorView.dom.blur();
      document.getSelection()?.removeAllRanges();
    }
  }, { signal });

  window.addEventListener("keydown", (e) => {
    // 글자 조합 중에는 Delete·Esc를 건드리지 않음 (Ctrl·Cmd 조합은 조합 중이라 와도 복사·잘라내기로 처리)
    if (selected.length === 0 || (e.isComposing && !e.ctrlKey && !e.metaKey)) return;
    const ids = selected;
    const action = marqueeKeyAction(e);
    if (action === "delete") {
      e.preventDefault();
      e.stopPropagation();
      clear();
      editor.removeBlocks(ids.filter((id) => editor.getBlock(id)));
      return;
    }
    if (action === "cut") {
      e.preventDefault();
      e.stopPropagation();
      // 블록 범위를 잠깐 선택해 복사한 뒤 블록을 지움
      copyBlocks(editor, ids);
      // 복사 이벤트로 지워진 잘라내기 기록을 다시 남기도록 알림 (잘라낸 페이지 블록은 붙여넣으면 옮김, editor/pagePaste)
      editor.prosemirrorView.dom.dispatchEvent(new CustomEvent(BLOCKS_CUT_EVENT, { detail: ids }));
      clear();
      editor.removeBlocks(ids.filter((id) => editor.getBlock(id)));
      return;
    }
    if (action === "copy") {
      e.preventDefault();
      copyBlocks(editor, ids);
      // 복사는 잘라내기 기록을 지움 (클립보드 복사 이벤트를 직접 처리해 편집기 쪽 복사 감지가 돌지 않으므로 여기서)
      clearPageCut();
      collapseSelection(editor);
      editor.prosemirrorView.dom.blur();
      document.getSelection()?.removeAllRanges();
      return;
    }
    // Esc는 선택 해제, 그 밖의 키는 무시 (편집기 포커스가 없어 글자가 들어가지 않음)
    if (action === "escape") {
      e.preventDefault();
      clear();
    }
  }, { capture: true, signal });

  // 블록을 옮기거나 다른 사람이 고치면 표시가 어긋나므로 해제
  const offChange = editor.onChange(() => clear());
  signal.addEventListener("abort", () => {
    offChange?.();
    finishBox();
    mark([]);
  });
}
