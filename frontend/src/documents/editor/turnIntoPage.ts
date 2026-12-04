import { plainText } from "./plainText";
import { markPagesMoved } from "./blockMove";
import { pageIdsIn } from "./pagePaste";

// 블록 메뉴 "전환 > 페이지" (노션과 같음)
// 블록 글을 제목으로 새 하위 페이지를 만들고, 블록 안의 하위 블록은 새 페이지 본문으로 옮긴 뒤, 블록을 그 페이지 블록으로 바꿈
// 하위 블록을 옮기다 실패하면 옮긴 페이지를 되돌리고 만든 페이지는 지움 (블록은 그대로)

interface BlockLike {
  id: string;
  type: string;
  content?: unknown;
  props?: Record<string, unknown>;
  children?: BlockLike[];
}

export interface TurnIntoPageActions {
  // 지금 페이지 아래에 새 페이지를 만들고 ID를 돌려줌 (제목이 비면 서버 기본 제목)
  createPage: (title: string) => Promise<number>;
  movePage: (pageId: number, parentId: number) => Promise<void>;
  appendBlocks: (documentId: number, blocks: BlockLike[]) => Promise<void>;
  deletePage: (documentId: number) => Promise<void>;
  // 원래 블록을 새 페이지 블록으로 바꿈
  replaceWithPage: (documentId: number) => void;
}

// 문서 제목 최대 길이 (서버 검사와 같음)
const TITLE_MAX = 200;

export function pageTitleOf(block: Pick<BlockLike, "content">): string {
  return plainText(block.content).replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
}

export async function turnBlockIntoPage(
  { block, sourceDocumentId }: { block: BlockLike; sourceDocumentId: number },
  actions: TurnIntoPageActions,
): Promise<number> {
  const createdId = await actions.createPage(pageTitleOf(block));
  const children = block.children ?? [];
  const pageIds = pageIdsIn(children);
  const moved: number[] = [];
  if (children.length > 0) {
    try {
      for (const pageId of pageIds) {
        await actions.movePage(pageId, createdId);
        moved.push(pageId);
      }
      await actions.appendBlocks(createdId, children);
    } catch (error) {
      for (const pageId of moved.reverse()) {
        await actions.movePage(pageId, sourceDocumentId).catch(() => undefined);
      }
      await actions.deletePage(createdId).catch(() => undefined);
      throw error;
    }
  }
  // 원래 블록을 지울 때 안에 있던 페이지가 휴지통으로 가지 않도록 옮겨 간 것으로 기록
  markPagesMoved(pageIds);
  actions.replaceWithPage(createdId);
  return createdId;
}
