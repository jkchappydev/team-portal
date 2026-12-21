import { afterEach, describe, expect, it } from "vitest";
import { isFormattingToolbarOpen, shouldOnlyDismiss } from "./toolbarDismiss";

// 편집기 본문(페이지 블록 링크·체크박스·일반 글)과 떠 있는 도구 막대
function setup() {
  document.body.innerHTML = `
    <div class="ProseMirror" contenteditable="true">
      <p id="text">일반 글</p>
      <a id="page" class="page-block" href="/documents/2" contenteditable="false"><span id="page-title">하위 페이지</span></a>
      <input id="check" type="checkbox" />
      <div class="bn-file-block-content-wrapper" contenteditable="false">
        <div class="bn-visual-media-wrapper"><img id="image" class="bn-visual-media" /><div id="resize" class="bn-resize-handle"></div></div>
      </div>
    </div>
    <div class="bn-formatting-toolbar"><button id="bold">B</button></div>`;
  return document.querySelector(".ProseMirror")!;
}

describe("toolbarDismiss", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("도구 막대가 떠 있는지 화면에서 확인한다", () => {
    setup();
    expect(isFormattingToolbarOpen(document)).toBe(true);
    document.querySelector(".bn-formatting-toolbar")!.remove();
    expect(isFormattingToolbarOpen(document)).toBe(false);
  });

  it("도구 막대가 떠 있으면 페이지 블록(안쪽 제목 포함)·체크박스 누름은 막대만 닫는다", () => {
    const editor = setup();
    expect(shouldOnlyDismiss(document.getElementById("page"), editor, true)).toBe(true);
    expect(shouldOnlyDismiss(document.getElementById("page-title"), editor, true)).toBe(true);
    expect(shouldOnlyDismiss(document.getElementById("check"), editor, true)).toBe(true);
  });

  it("일반 글 누름, 도구 막대 안 버튼, 편집기 밖, 막대가 닫혀 있을 때는 원래대로 동작한다", () => {
    const editor = setup();
    expect(shouldOnlyDismiss(document.getElementById("text"), editor, true)).toBe(false);
    expect(shouldOnlyDismiss(document.getElementById("bold"), editor, true)).toBe(false);
    expect(shouldOnlyDismiss(document.body, editor, true)).toBe(false);
    expect(shouldOnlyDismiss(document.getElementById("page"), editor, false)).toBe(false);
  });

  it("이미지를 선택해 도구 막대가 떠 있어도 크기 조절 손잡이 누름은 막지 않는다", () => {
    const editor = setup();
    expect(shouldOnlyDismiss(document.getElementById("resize"), editor, true)).toBe(false);
  });
});
