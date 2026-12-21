import { describe, expect, it, vi } from "vitest";
import { BlockNoteEditor } from "@blocknote/core";
import { SideMenuExtension } from "@blocknote/core/extensions";
import { anchorAt, blockMarqueeExtension, copyBlocks, installBlockMarquee, marqueeKeyAction, marqueeRect, marqueeSelection, pickMarqueeBlocks, readMarqueeBlocks, lineAt, gapAt } from "./blockMarquee";
import { editorSchema } from "./schema";
import type { MarqueeBlock } from "./blockMarquee";

const rect = (top: number, bottom: number) => ({ left: 100, right: 600, top, bottom });
const block = (id: string, top: number, bottom: number, children: MarqueeBlock[] = []): MarqueeBlock => ({
  id, rect: rect(top, bottom), childrenTop: children.length > 0 ? children[0].rect.top : undefined, children,
});

// 0~30 a, 40~140 콜아웃{50~80 제목, 80~110 본문}, 150~180 b
const doc = [
  block("a", 0, 30),
  block("callout", 40, 140, [block("title", 50, 80), block("body", 80, 110)]),
  block("b", 150, 180),
];

describe("끌어서 여러 블록 고르기", () => {
  it("사각형에 걸린 바깥 블록을 고른다 (콜아웃은 통째로)", () => {
    expect(pickMarqueeBlocks(doc, { left: 50, right: 300, top: 10, bottom: 160 })).toEqual(["a", "callout", "b"]);
  });

  it("블록 글 영역에 닿지 않으면 고르지 않는다 (왼쪽 여백에서만 끈 경우)", () => {
    expect(pickMarqueeBlocks(doc, { left: 20, right: 90, top: 10, bottom: 160 })).toEqual([]);
  });

  it("콜아웃 안 줄 영역에서만 끌면 그 안의 줄을 고른다", () => {
    expect(pickMarqueeBlocks(doc, { left: 50, right: 300, top: 60, bottom: 100 })).toEqual(["title", "body"]);
  });

  it("콜아웃 위 끝을 넘어 끌면 콜아웃 통째로 고른다", () => {
    expect(pickMarqueeBlocks(doc, { left: 50, right: 300, top: 35, bottom: 100 })).toEqual(["callout"]);
  });
});

describe("끄는 도중 스크롤", () => {
  it("시작점을 본문 기준으로 기억해 본문이 위로 스크롤돼도 처음 누른 자리에서 사각형이 시작된다", () => {
    // 본문 위 끝이 화면 100px일 때 (20, 150)을 누름
    const anchor = anchorAt({ left: 0, top: 100 }, 20, 150);
    // 마우스는 그대로 (300, 400)인데 휠로 200px 내려 본문 위 끝이 화면 -100px이 됨
    expect(marqueeRect(anchor, { left: 0, top: -100 }, 300, 400)).toEqual({ left: 20, top: -50, right: 300, bottom: 400 });
  });

  it("위로 끌면 시작점이 아래쪽 끝이 된다", () => {
    const anchor = anchorAt({ left: 10, top: 0 }, 50, 500);
    expect(marqueeRect(anchor, { left: 10, top: 0 }, 30, 200)).toEqual({ left: 30, top: 200, right: 50, bottom: 500 });
  });
});

describe("고른 블록 복사", () => {
  // 예전에는 글자 선택으로 범위를 잡아 복사해, 페이지 블록처럼 글자가 없는 블록은 담기지 않고 화면 글자만 붙여넣어졌음
  it("고른 블록을 편집기 내부 형식(blocknote/html)으로 클립보드에 직접 넣어 붙여넣으면 같은 블록으로 읽힌다", () => {
    const editor = BlockNoteEditor.create({
      initialContent: [
        { type: "paragraph", content: "줄 1" },
        { type: "heading", props: { level: 2 }, content: "제목" },
        { type: "paragraph", content: "줄 3" },
      ],
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    editor.mount(host);
    const data = new Map<string, string>();
    let reachedEditor = false;
    const onEditorCopy = () => { reachedEditor = true; };
    host.addEventListener("copy", onEditorCopy);
    // jsdom에는 execCommand("copy")가 없어 브라우저처럼 copy 이벤트를 일으킴
    document.execCommand = vi.fn(() => {
      const event = new Event("copy", { bubbles: true, cancelable: true }) as ClipboardEvent;
      Object.defineProperty(event, "clipboardData", { value: { setData: (type: string, value: string) => data.set(type, value) } });
      host.dispatchEvent(event);
      return true;
    });
    const ids = editor.document.slice(0, 2).map((block) => block.id);

    copyBlocks(editor, ids);

    expect(data.get("text/plain")).toContain("줄 1");
    const parsed = editor.tryParseHTMLToBlocks(data.get("blocknote/html")!);
    expect(parsed.map((block) => [block.type, (block.props as { level?: number }).level])).toEqual([["paragraph", undefined], ["heading", 2]]);
    // 편집기 자체 복사 처리가 클립보드를 덮어쓰지 않음
    expect(reachedEditor).toBe(false);
    editor.unmount();
    host.remove();
  });
});

describe("고른 블록 단축키", () => {
  const key = (key: string, code: string, ctrlKey = false) => ({ key, code, ctrlKey, metaKey: false });

  // 한글 입력 상태에서는 Ctrl+C·X의 key가 자모나 "Process"로 오므로 자판 위치로도 판단
  it("한글 입력 상태의 Ctrl+C·X도 복사·잘라내기로 본다", () => {
    expect(marqueeKeyAction(key("ㅊ", "KeyC", true))).toBe("copy");
    expect(marqueeKeyAction(key("Process", "KeyC", true))).toBe("copy");
    expect(marqueeKeyAction(key("ㅌ", "KeyX", true))).toBe("cut");
    expect(marqueeKeyAction(key("Process", "KeyX", true))).toBe("cut");
  });

  it("영문 입력 상태와 Cmd 조합도 그대로 처리한다", () => {
    expect(marqueeKeyAction(key("c", "KeyC", true))).toBe("copy");
    expect(marqueeKeyAction(key("C", "KeyC", true))).toBe("copy");
    expect(marqueeKeyAction({ key: "x", code: "KeyX", ctrlKey: false, metaKey: true })).toBe("cut");
  });

  it("Ctrl 없이 누른 c는 아무것도 하지 않고 Delete·Backspace·Esc는 각각 처리한다", () => {
    expect(marqueeKeyAction(key("ㅊ", "KeyC"))).toBeNull();
    expect(marqueeKeyAction(key("c", "KeyC"))).toBeNull();
    expect(marqueeKeyAction(key("Delete", "Delete"))).toBe("delete");
    expect(marqueeKeyAction(key("Process", "Backspace"))).toBe("delete");
    expect(marqueeKeyAction(key("Escape", "Escape"))).toBe("escape");
  });
});

describe("고른 블록을 손잡이로 끌기", () => {
  // 블록 i는 화면 위 i*30 ~ i*30+30에 있다고 보고, 사각형으로 2~4번째 블록을 고른 상태를 만듦
  const setup = () => {
    const editor = BlockNoteEditor.create({
      initialContent: Array.from({ length: 6 }, (_, i) => ({ type: "paragraph" as const, content: `줄 ${i + 1}` })),
    });
    const area = document.createElement("main");
    const host = document.createElement("div");
    const sideMenu = document.createElement("div");
    sideMenu.className = "bn-side-menu";
    const handle = document.createElement("div");
    handle.setAttribute("draggable", "true");
    sideMenu.appendChild(handle);
    area.append(host, sideMenu);
    document.body.appendChild(area);
    editor.mount(host);
    const ids = editor.document.map((block) => block.id);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const index = ids.indexOf(this.getAttribute("data-id") ?? "");
      if (index < 0 || !this.classList.contains("bn-block")) return new DOMRect(0, 0, 700, 0);
      return new DOMRect(100, index * 30, 500, 30);
    });
    const controller = new AbortController();
    installBlockMarquee(editor, area, controller.signal);
    const mouse = (type: string, target: EventTarget, x: number, y: number) =>
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
    mouse("mousedown", area, 20, 35);
    mouse("mousemove", document, 400, 100);
    mouse("mouseup", document, 400, 100);
    const cleanup = () => {
      controller.abort();
      editor.unmount();
      area.remove();
      vi.restoreAllMocks();
    };
    return { editor, ids, area, handle, mouse, cleanup };
  };

  // 예전에는 손잡이를 누르는 순간 고른 블록이 풀려 손잡이 블록 하나만 옮겨졌음
  it("고른 블록이 있을 때 손잡이를 눌러도 선택이 남아 함께 끌 수 있다", () => {
    const { editor, ids, handle, mouse, cleanup } = setup();
    expect(marqueeSelection(editor)).toEqual(ids.slice(1, 4));

    mouse("mousedown", handle, 130, 45);
    expect(marqueeSelection(editor)).toEqual(ids.slice(1, 4));

    handle.dispatchEvent(new Event("dragend", { bubbles: true }));
    expect(marqueeSelection(editor)).toEqual([]);
    cleanup();
  });

  it("손잡이를 누르고 끌지 않고 떼면 선택을 푼다", () => {
    const { editor, handle, mouse, cleanup } = setup();
    mouse("mousedown", handle, 130, 45);
    mouse("mouseup", document, 130, 45);
    expect(marqueeSelection(editor)).toEqual([]);
    cleanup();
  });

  // 예전에는 손잡이를 누르면 메뉴로 포커스가 넘어가 Ctrl+C가 브라우저 기본 복사가 되어 페이지 블록이 이미지로 붙여넣어졌음
  it("손잡이를 끌지 않고 누르면 그 블록을 고른 블록으로 잡아 Delete 등이 블록 단위로 동작한다", () => {
    // 손잡이 상태가 보이면 BlockNote가 마우스 위치의 요소를 찾는데 jsdom에는 없어 빈 목록으로 대신함
    const original = document.elementsFromPoint;
    document.elementsFromPoint = () => [];
    const { editor, ids, handle, mouse, cleanup } = setup();
    const target = editor.getBlock(ids[4])!;
    editor.getExtension(SideMenuExtension)!.store.setState({ show: true, block: target, referencePos: new DOMRect() } as never);
    mouse("mousedown", handle, 130, 135);
    mouse("mouseup", document, 130, 135);
    mouse("click", handle, 130, 135);
    expect(marqueeSelection(editor)).toEqual([ids[4]]);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    expect(editor.getBlock(ids[4])).toBeUndefined();
    cleanup();
    document.elementsFromPoint = original;
  });

  it("손잡이가 아닌 곳을 누르면 바로 선택을 푼다", () => {
    const { editor, area, mouse, cleanup } = setup();
    mouse("mousedown", area, 20, 300);
    expect(marqueeSelection(editor)).toEqual([]);
    cleanup();
  });
});

describe("토글·열 묶음이 섞인 문서의 블록 읽기", () => {
  it("토글·열 묶음과 그 뒤 블록도 모두 고를 수 있는 블록으로 읽는다", () => {
    const original = Element.prototype.getBoundingClientRect;
    // jsdom은 크기가 0이라 모든 요소를 높이 10으로 둠
    Element.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 10, left: 0, right: 100, width: 100, height: 10, x: 0, y: 0, toJSON: () => ({}) });
    try {
      const editor = BlockNoteEditor.create({ schema: editorSchema, initialContent: [
        { id: "p1", type: "paragraph", content: "가" },
        { id: "t1", type: "toggleListItem", content: "기존", children: [{ id: "tc", type: "paragraph", content: "안" }] },
        { id: "b1", type: "bulletListItem", content: "유저", children: [{ id: "b2", type: "bulletListItem", content: "Repo" }] },
        { id: "q1", type: "quote", content: "자주있는 CS" },
        { id: "cl", type: "columnList", children: [
          { id: "c1", type: "column", props: { width: 1 }, children: [{ id: "in1", type: "toggleListItem", content: "열 안 토글" }] },
        ] },
        { id: "p2", type: "paragraph", content: "나" },
      ] });
      const host = document.createElement("div");
      document.body.appendChild(host);
      editor.mount(host);
      const root = editor.prosemirrorView.dom;
      const blocks = readMarqueeBlocks(root);
      // 열 묶음(.bn-block-outer로 감싸지 않음)도 고를 수 있고, 그 안의 블록은 열 묶음의 하위로 읽음
      expect(blocks.map((b) => b.id)).toEqual(["p1", "t1", "b1", "q1", "cl", "p2"]);
      // BlockNote가 열 끝에 빈 줄을 하나 더 붙일 수 있어 첫 블록만 확인
      expect(blocks.find((b) => b.id === "cl")!.children[0].id).toBe("in1");
      // 토글 안 블록(.bn-toggle-frame 안)도 하위로 읽어 토글 안에서만 고를 수 있음
      expect(blocks.find((b) => b.id === "t1")!.children.map((b) => b.id)).toEqual(["tc"]);
      editor.unmount();
      host.remove();
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
  });
});

describe("고른 블록 표시", () => {
  // 예전에는 DOM에 속성을 직접 붙여, 편집기가 토글 구간을 다시 그리면 그 사이 블록 표시가 사라졌음
  it("편집기 decoration으로 표시해 토글이 섞인 문서를 다시 그려도 고른 블록 표시가 남는다", () => {
    const editor = BlockNoteEditor.create({ schema: editorSchema, extensions: [blockMarqueeExtension()], initialContent: [
      { id: "p1", type: "paragraph", content: "가" },
      { id: "t1", type: "toggleListItem", content: "기존", children: [{ id: "tc", type: "paragraph", content: "안" }] },
      { id: "b1", type: "bulletListItem", content: "유저" },
      { id: "p2", type: "paragraph", content: "나" },
    ] });
    const area = document.createElement("main");
    const host = document.createElement("div");
    area.append(host);
    document.body.appendChild(area);
    editor.mount(host);
    const order = ["p1", "t1", "b1", "p2"];
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const index = order.indexOf(this.getAttribute("data-id") ?? "");
      if (index < 0 || !this.classList.contains("bn-block")) return new DOMRect(0, 0, 700, 0);
      return new DOMRect(100, index * 30, 500, 30);
    });
    const controller = new AbortController();
    installBlockMarquee(editor, area, controller.signal);
    const mouse = (type: string, target: EventTarget, x: number, y: number) =>
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
    mouse("mousedown", area, 20, 5);
    mouse("mousemove", document, 400, 115);
    mouse("mouseup", document, 400, 115);
    const root = editor.prosemirrorView.dom;
    const shown = () => Array.from(root.querySelectorAll(".bn-block-outer[data-marquee-selected]")).map((el) => el.getAttribute("data-id"));
    expect(marqueeSelection(editor)).toEqual(order);
    expect(shown()).toEqual(order);
    expect(root.classList.contains("block-marquee-active")).toBe(true);

    // 편집기가 문서 전체를 다시 그려도 표시가 그대로
    editor.prosemirrorView.updateState(editor.prosemirrorView.state);
    editor.prosemirrorView.dispatch(editor.prosemirrorView.state.tr.setMeta("forceRedraw", true));
    expect(shown()).toEqual(order);

    // Esc로 풀면 표시도 사라짐
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(shown()).toEqual([]);
    expect(root.classList.contains("block-marquee-active")).toBe(false);
    controller.abort();
    editor.unmount();
    area.remove();
    vi.restoreAllMocks();
  });
});

// 편집기 여백을 누른 높이의 글 줄 (여백 클릭 시 그 줄에 커서를 두는 데 사용)
describe("lineAt", () => {
  it("누른 높이에 있는 가장 안쪽 글 줄을 찾고, 글 줄이 없는 높이면 null", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div class="bn-block-content"><p class="bn-inline-content" id="a">링크 줄</p></div>
      <div class="bn-block-content"><p class="bn-inline-content" id="b">끝</p></div>`;
    const place = (id: string, top: number) => {
      root.querySelector("#" + id)!.getBoundingClientRect = () => ({ top, bottom: top + 20, left: 332, right: 780, height: 20, width: 448, x: 332, y: top, toJSON: () => ({}) }) as DOMRect;
    };
    place("a", 100);
    place("b", 140);
    expect(lineAt(root, 110)?.id).toBe("a");
    expect(lineAt(root, 150)?.id).toBe("b");
    expect(lineAt(root, 130)).toBeNull();
  });
});

// 글이 없는 블록(페이지·이미지 등)과 다음 블록 사이 빈 곳 (노션처럼 누르면 그 사이에 빈 줄을 둠)
describe("gapAt", () => {
  const setup = () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <div class="bn-block-outer" data-id="text"><div class="bn-block"><div class="bn-block-content" data-content-type="paragraph" id="c-text"><p class="bn-inline-content">글</p></div></div></div>
      <div class="bn-block-outer" data-id="page"><div class="bn-block"><div class="bn-block-content" data-content-type="page" id="c-page"><a>Next.js</a></div></div></div>
      <div class="bn-block-outer" data-id="heading"><div class="bn-block"><div class="bn-block-content" data-content-type="heading" id="c-heading"><h2 class="bn-inline-content">ETC</h2></div></div></div>
      <div class="bn-block-outer" data-id="image"><div class="bn-block"><div class="bn-block-content" data-content-type="image" id="c-image"></div></div></div>
      <div class="bn-block-outer" data-id="empty"><div class="bn-block"><div class="bn-block-content" data-content-type="paragraph" id="c-empty"><p class="bn-inline-content"></p></div></div></div>`;
    const place = (id: string, top: number, bottom: number) => {
      root.querySelector("#" + id)!.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 700, height: bottom - top, width: 700, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    };
    // 블록은 위아래로 붙어 있고, 제목은 위 간격을 안쪽 여백으로 가져 글 줄이 블록보다 아래에서 시작함
    const inline = (id: string) => root.querySelector(`#${id} .bn-inline-content`)!;
    const placeEl = (el: Element, top: number, bottom: number) => {
      el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 700, height: bottom - top, width: 700, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    };
    place("c-text", 0, 40);
    placeEl(inline("c-text"), 3, 37);
    place("c-page", 40, 70);
    place("c-heading", 70, 136);
    placeEl(inline("c-heading"), 100, 136);
    place("c-image", 136, 350);
    place("c-empty", 350, 400);
    placeEl(inline("c-empty"), 353, 397);
    return root;
  };

  it("글이 없는 블록과 다음 제목 글 줄 사이(제목 위 여백)면 그 블록 뒤에 줄을 넣는다", () => {
    expect(gapAt(setup(), 85)).toEqual({ afterId: "page" });
  });

  it("바로 아래가 빈 줄이면 새로 넣지 않고 그 줄을 쓴다", () => {
    expect(gapAt(setup(), 351)).toEqual({ afterId: "image", emptyId: "empty" });
  });

  it("글 블록 아래 빈 곳이나 블록 위를 누르면 대상이 아니다", () => {
    const root = setup();
    expect(gapAt(root, 38)).toBeNull();
    expect(gapAt(root, 120)).toBeNull();
    expect(gapAt(root, 60)).toBeNull();
    expect(gapAt(root, 200)).toBeNull();
  });
});
