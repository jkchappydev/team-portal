import { insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import type { BlockNoteEditor } from "@blocknote/core";

type AnyEditor = BlockNoteEditor<any, any, any>;

// 새 열 묶음: 같은 너비의 열마다 빈 줄 하나
export function newColumnList(count: number) {
  return {
    type: "columnList" as const,
    children: Array.from({ length: count }, () => ({ type: "column" as const, props: { width: 1 }, children: [{ type: "paragraph" as const }] })),
  };
}

// 커서가 열 안에 있는지 (열 안에는 열 묶음을 넣을 수 없음)
export function isInsideColumn(editor: AnyEditor): boolean {
  let block = editor.getParentBlock(editor.getTextCursorPosition().block);
  while (block) {
    if (block.type === "column") return true;
    block = editor.getParentBlock(block);
  }
  return false;
}

// 슬래시 메뉴로 하위 블록이 있는 블록을 넣을 때 쓰는 insertOrUpdateBlockForSlashMenu
// 빈 줄을 새 블록으로 바꾸면 그 줄 아래에 들여 쓴 하위 블록(이미지 등)이 새 블록의 하위로 덮여 사라지므로,
// 바꾼 경우에는 원래 하위 블록을 새 블록 바로 뒤에 같은 단계로 다시 넣어 잃지 않게 함
export function insertKeepingChildren(editor: AnyEditor, block: any) {
  const current = editor.getTextCursorPosition().block;
  const children = current.children;
  const inserted = insertOrUpdateBlockForSlashMenu(editor, block);
  if (inserted.id === current.id && children.length > 0) editor.insertBlocks(children, inserted, "after");
  return inserted;
}

// "/2단"·"/3단": 슬래시를 친 줄(비어 있으면 그 줄을 바꾸고 아니면 아래)에 열 묶음을 넣고 첫 열로 커서를 옮김
export function insertColumns(editor: AnyEditor, count: number): void {
  if (isInsideColumn(editor)) return;
  const list = insertKeepingChildren(editor, newColumnList(count) as any) as any;
  const first = list?.children?.[0]?.children?.[0];
  if (first) editor.setTextCursorPosition(first, "start");
}
