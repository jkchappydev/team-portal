import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// 편집기 없이 + 버튼만 그리도록 BlockNote 훅·컴포넌트를 흉내 냄
const editor = {
  insertBlocks: vi.fn(() => [{ id: "new" }]),
  setTextCursorPosition: vi.fn(),
  focus: vi.fn(),
  getParentBlock: vi.fn(() => undefined),
};
const suggestionMenu = { openSuggestionMenu: vi.fn() };
vi.mock("@blocknote/react", () => ({
  useComponentsContext: () => ({
    SideMenu: {
      Button: ({ label, icon, onClick }: { label: string; icon: ReactNode; onClick?: () => void }) => (
        <button type="button" aria-label={label} onClick={onClick}>{icon}</button>
      ),
    },
  }),
  useDictionary: () => ({ side_menu: { add_block_label: "블록 추가" } }),
  useBlockNoteEditor: () => editor,
  useExtension: () => suggestionMenu,
  useExtensionState: (_extension: unknown, { selector }: { selector: (state: unknown) => unknown }) =>
    selector({ block: { id: "current" }, show: false }),
  SideMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DragHandleButton: () => null,
}));

const { NotionSideMenu } = await import("./NotionSideMenu");

describe("+ 버튼 누르기", () => {
  afterEach(cleanup);

  it("아이콘이 아니라 버튼 자체(넓힌 클릭 영역 포함)를 눌러도 아래에 새 줄을 넣고 스타일 메뉴를 연다", () => {
    render(<NotionSideMenu />);
    // 넓힌 클릭 영역 층(::after)을 누르면 이벤트 대상은 아이콘이 아니라 버튼
    fireEvent.click(screen.getByRole("button", { name: "블록 추가" }));
    expect(editor.insertBlocks).toHaveBeenCalledWith([{ type: "paragraph" }], "current", "after");
    expect(suggestionMenu.openSuggestionMenu).toHaveBeenCalledWith("/");
  });
});
