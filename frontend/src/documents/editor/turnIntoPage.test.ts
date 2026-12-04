import { describe, expect, it, vi } from "vitest";
import { isPageMoved } from "./blockMove";
import { pageTitleOf, turnBlockIntoPage } from "./turnIntoPage";
import type { TurnIntoPageActions } from "./turnIntoPage";

const actions = (over: Partial<TurnIntoPageActions> = {}): TurnIntoPageActions => ({
  createPage: vi.fn(async () => 50),
  movePage: vi.fn(async () => undefined),
  appendBlocks: vi.fn(async () => undefined),
  deletePage: vi.fn(async () => undefined),
  replaceWithPage: vi.fn(),
  ...over,
});

describe("turnIntoPage", () => {
  it("블록 글을 서식 없이 한 줄 제목으로 쓴다 (200자까지)", () => {
    expect(pageTitleOf({ content: [{ type: "text", text: "  회의 ", styles: { bold: true } }, { type: "text", text: "\n메모", styles: {} }] })).toBe("회의 메모");
    expect(pageTitleOf({ content: [] })).toBe("");
    expect(pageTitleOf({ content: "가".repeat(250) })).toHaveLength(200);
  });

  it("하위 블록이 없으면 페이지를 만들고 블록을 그 페이지 블록으로 바꾼다", async () => {
    const a = actions();
    const id = await turnBlockIntoPage({ block: { id: "b", type: "paragraph", content: "기획안", children: [] }, sourceDocumentId: 7 }, a);
    expect(id).toBe(50);
    expect(a.createPage).toHaveBeenCalledWith("기획안");
    expect(a.appendBlocks).not.toHaveBeenCalled();
    expect(a.replaceWithPage).toHaveBeenCalledWith(50);
  });

  it("하위 블록은 새 페이지 본문으로, 그 안의 페이지는 새 페이지 아래로 옮긴다", async () => {
    const a = actions();
    const children = [
      { id: "c1", type: "paragraph", content: "내용", children: [] },
      { id: "c2", type: "page", props: { documentId: 31 }, children: [] },
    ];
    await turnBlockIntoPage({ block: { id: "b", type: "toggleListItem", content: "묶음", children }, sourceDocumentId: 7 }, a);
    expect(a.movePage).toHaveBeenCalledWith(31, 50);
    expect(a.appendBlocks).toHaveBeenCalledWith(50, children);
    expect(a.replaceWithPage).toHaveBeenCalledWith(50);
    // 원래 블록이 지워질 때 하위 페이지를 휴지통으로 보내지 않음
    expect(isPageMoved(31)).toBe(true);
  });

  it("하위 블록을 옮기지 못하면 옮긴 페이지를 되돌리고 만든 페이지를 지우며 블록은 그대로 둔다", async () => {
    const a = actions({ appendBlocks: vi.fn(async () => { throw new Error("저장 실패"); }) });
    const children = [{ id: "c2", type: "page", props: { documentId: 32 }, children: [] }];
    await expect(turnBlockIntoPage({ block: { id: "b", type: "paragraph", content: "x", children }, sourceDocumentId: 7 }, a))
      .rejects.toThrow("저장 실패");
    expect(a.movePage).toHaveBeenLastCalledWith(32, 7);
    expect(a.deletePage).toHaveBeenCalledWith(50);
    expect(a.replaceWithPage).not.toHaveBeenCalled();
  });
});
