import { describe, expect, it } from "vitest";
import { activeOutlineId, collectOutline, outlineIndent } from "./outline";

const heading = (id: string, level: number, text: string, children: { id: string; type: string }[] = []) => ({
  id, type: "heading", props: { level }, content: [{ type: "text", text, styles: {} }], children,
});

describe("본문 목차", () => {
  it("제목 블록을 본문 순서대로 모으고, 안쪽 블록의 제목과 링크 글자도 포함하며 빈 제목은 뺀다", () => {
    const blocks = [
      heading("a", 1, "개요"),
      { id: "p", type: "paragraph", content: [{ type: "text", text: "본문", styles: {} }], children: [] },
      { id: "t", type: "toggleListItem", content: [], children: [heading("b", 2, "토글 안 제목")] },
      { id: "c", type: "heading", props: { level: 3 }, content: [{ type: "link", href: "x", content: [{ type: "text", text: "링크 제목", styles: {} }] }] },
      heading("e", 2, "   "),
      heading("f", 5, "작은 제목"),
    ];
    expect(collectOutline(blocks)).toEqual([
      { id: "a", text: "개요", level: 1 },
      { id: "b", text: "토글 안 제목", level: 2 },
      { id: "c", text: "링크 제목", level: 3 },
      { id: "f", text: "작은 제목", level: 3 },
    ]);
  });

  it("들여쓰기는 가장 큰 제목 단계를 기준으로 한다", () => {
    const items = [{ id: "a", text: "가", level: 2 }, { id: "b", text: "나", level: 3 }];
    expect(outlineIndent(items, items[0])).toBe(0);
    expect(outlineIndent(items, items[1])).toBe(1);
  });

  it("기준선을 지난 마지막 제목을 지금 읽는 부분으로 본다", () => {
    const tops = [{ id: "a", top: -300 }, { id: "b", top: 40 }, { id: "c", top: 600 }];
    expect(activeOutlineId(tops, 120)).toBe("b");
    expect(activeOutlineId(tops, -500)).toBe("a");
    expect(activeOutlineId([], 0)).toBeNull();
  });
});
