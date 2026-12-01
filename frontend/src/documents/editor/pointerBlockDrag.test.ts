import { afterEach, describe, expect, it } from "vitest";
import { indicatorRect } from "./pointerBlockDrag";

// jsdom은 레이아웃을 계산하지 않아 블록·내용 상자 위치를 직접 지정
function rect(el: Element, r: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect;
}

function setup() {
  document.body.innerHTML = `<div class="bn-block-outer" data-id="b1"><div class="bn-block"><div class="bn-block-content">글</div></div></div>`;
  rect(document.querySelector(".bn-block-outer")!, { left: 300, top: 100, width: 700, height: 60 });
  rect(document.querySelector(".bn-block-content")!, { left: 320, top: 100, width: 600, height: 30 });
  return document.body;
}

describe("indicatorRect", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("위·아래 놓기는 블록 위·아래 끝 가로선 (하위 블록까지 포함한 아래 끝)", () => {
    const root = setup();
    expect(indicatorRect(root, { blockId: "b1", placement: "before" })).toEqual({ left: 320, top: 99, width: 600, height: 3 });
    expect(indicatorRect(root, { blockId: "b1", placement: "after" })).toEqual({ left: 320, top: 158, width: 600, height: 3 });
  });

  it("첫 하위로 넣기는 들여 쓴 가로선, 옆 놓기는 세로선", () => {
    const root = setup();
    expect(indicatorRect(root, { blockId: "b1", placement: "firstChild" })).toEqual({ left: 344, top: 129, width: 576, height: 3 });
    expect(indicatorRect(root, { blockId: "b1", placement: "left" })).toEqual({ left: 318, top: 100, width: 3, height: 30 });
    expect(indicatorRect(root, { blockId: "b1", placement: "right" })).toEqual({ left: 919, top: 100, width: 3, height: 30 });
  });

  it("페이지 안에 넣기는 선 대신 줄 강조라 선이 없고, 없는 블록도 선이 없다", () => {
    const root = setup();
    expect(indicatorRect(root, { blockId: "b1", placement: "intoPage" })).toBeNull();
    expect(indicatorRect(root, { blockId: "없음", placement: "before" })).toBeNull();
  });

  // 페이지 블록처럼 직접 만든 블록은 내용 요소가 .react-renderer로 한 겹 더 감싸져 있음 (예전엔 선을 못 그렸음)
  it("페이지 블록(감싼 내용 요소)도 위·아래 선을 그린다", () => {
    document.body.innerHTML = `<div class="bn-block-outer" data-id="page"><div class="bn-block"><div class="react-renderer"><div class="bn-block-content">하위 페이지</div></div></div></div>`;
    rect(document.querySelector(".bn-block-outer")!, { left: 300, top: 100, width: 700, height: 36 });
    rect(document.querySelector(".bn-block-content")!, { left: 320, top: 100, width: 600, height: 36 });
    expect(indicatorRect(document.body, { blockId: "page", placement: "before" })).toEqual({ left: 320, top: 99, width: 600, height: 3 });
    expect(indicatorRect(document.body, { blockId: "page", placement: "after" })).toEqual({ left: 320, top: 134, width: 600, height: 3 });
  });
});
