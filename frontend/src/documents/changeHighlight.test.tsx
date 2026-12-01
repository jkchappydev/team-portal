import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findChangedBlocks, highlightState, readHighlightIds, useChangeHighlight } from "./changeHighlight";

// 편집기가 그리는 블록 구조 (바깥 블록 안에 하위 블록 묶음)
const EDITOR_HTML = `
  <div class="bn-block-outer" data-id="a"><div class="bn-block">
    <div class="bn-block-content">A</div>
    <div class="bn-block-group">
      <div class="bn-block-outer" data-id="a1"><div class="bn-block"><div class="bn-block-content">A1</div></div></div>
    </div>
  </div></div>
  <div class="bn-block-outer" data-id="b"><div class="bn-block"><div class="bn-block-content">B</div></div></div>
`;

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  useChangeHighlight(ref);
  const location = useLocation();
  return (
    <>
      <div ref={ref} dangerouslySetInnerHTML={{ __html: EDITOR_HTML }} />
      <output data-testid="state">{JSON.stringify(location.state)}</output>
    </>
  );
}

describe("changeHighlight", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("넘겨받은 상태에서 블록 ID만 꺼낸다", () => {
    expect(readHighlightIds(highlightState(["x", "y"]))).toEqual(["x", "y"]);
    expect(readHighlightIds(null)).toEqual([]);
    expect(readHighlightIds({ highlightBlockIds: "x" })).toEqual([]);
    expect(readHighlightIds({ highlightBlockIds: ["x", 3, ""] })).toEqual(["x"]);
  });

  it("바뀐 블록을 본문 순서대로 찾고, 바깥 블록은 하위 블록을 빼고 그 줄만 고른다", () => {
    const root = document.createElement("div");
    root.innerHTML = EDITOR_HTML;
    expect(findChangedBlocks(root, ["b", "a"]).map((el) => el.textContent)).toEqual(["A", "B"]);
    expect(findChangedBlocks(root, ["a1"]).map((el) => el.textContent)).toEqual(["A1"]);
    expect(findChangedBlocks(root, ["없음"])).toEqual([]);
    // 페이지 블록(.react-renderer)·토글(.bn-toggle-slot)처럼 감싼 내용 요소도 찾음
    root.innerHTML = `<div class="bn-block-outer" data-id="p"><div class="bn-block"><div class="react-renderer"><div class="bn-block-content">P</div></div></div></div>
      <div class="bn-block-outer" data-id="t"><div class="bn-block"><div class="bn-toggle-frame"><div class="bn-toggle-slot"><div class="bn-block-content">T</div></div></div></div></div>`;
    expect(findChangedBlocks(root, ["p", "t"]).map((el) => el.textContent)).toEqual(["P", "T"]);
  });

  it("들어오면 바뀐 첫 블록으로 이동해 바뀐 블록만 잠깐 칠하고, 넘겨받은 표시는 지운다", async () => {
    const scrolled: string[] = [];
    const flashed: string[] = [];
    // jsdom에 없는 스크롤 이동 기능
    HTMLElement.prototype.scrollIntoView ??= () => {};
    vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (this: HTMLElement) {
      scrolled.push(this.textContent ?? "");
    });
    HTMLElement.prototype.animate ??= (() => ({})) as unknown as HTMLElement["animate"];
    vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(function (this: HTMLElement) {
      flashed.push(this.textContent ?? "");
      return {} as Animation;
    });

    render(
      <MemoryRouter initialEntries={[{ pathname: "/documents/1", state: highlightState(["b", "a1"]) }]}>
        <Probe />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("state").textContent).toBe("null"));
    expect(scrolled).toEqual(["A1"]);
    expect(flashed).toEqual(["A1", "B"]);
  });

  it("넘겨받은 표시가 없으면 아무것도 하지 않는다", async () => {
    const animate = vi.fn();
    HTMLElement.prototype.animate ??= (() => ({})) as unknown as HTMLElement["animate"];
    vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(animate);

    render(<MemoryRouter initialEntries={["/documents/1"]}><Probe /></MemoryRouter>);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(animate).not.toHaveBeenCalled();
  });
});
