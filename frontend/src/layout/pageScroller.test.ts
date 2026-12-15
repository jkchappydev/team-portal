import { afterEach, describe, expect, it } from "vitest";
import { pageScroller } from "./pageScroller";

describe("pageScroller", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("넓은 화면처럼 본문 스크롤 영역이 스크롤하면 그 요소를 돌려준다", () => {
    document.body.innerHTML = `<div class="app-scroll" style="overflow-y: auto"></div>`;
    expect(pageScroller()).toBe(document.querySelector(".app-scroll"));
  });

  it("좁은 화면처럼 본문 영역이 스크롤하지 않으면 문서 스크롤이므로 null", () => {
    document.body.innerHTML = `<div class="app-scroll"></div>`;
    expect(pageScroller()).toBeNull();
  });

  it("본문 스크롤 영역이 없으면 null", () => {
    expect(pageScroller()).toBeNull();
  });
});
