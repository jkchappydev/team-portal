// 본문 목차 한 줄: 제목 블록 ID, 글자, 단계(1~3, 4 이상은 3으로)
export interface OutlineItem {
  id: string;
  text: string;
  level: number;
}

interface OutlineBlock {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: OutlineBlock[];
}

function inlineText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content.map((part) => {
    if (typeof part !== "object" || part === null) return "";
    const p = part as { text?: unknown; content?: unknown };
    if (typeof p.text === "string") return p.text;
    // 링크는 안쪽 글자 묶음
    return inlineText(p.content);
  }).join("");
}

// 노션처럼 본문의 제목 블록을 순서대로 모음 (토글·콜아웃·열 안의 제목 포함, 빈 제목은 뺌)
export function collectOutline(blocks: OutlineBlock[]): OutlineItem[] {
  const result: OutlineItem[] = [];
  const walk = (list: OutlineBlock[]) => {
    for (const block of list) {
      if (block.type === "heading") {
        const text = inlineText(block.content).trim();
        if (text) result.push({ id: block.id, text, level: Math.min(Math.max(Number(block.props?.level) || 1, 1), 3) });
      }
      if (block.children?.length) walk(block.children);
    }
  };
  walk(blocks);
  return result;
}

// 목차 들여쓰기는 본문에서 가장 큰 제목 단계를 기준으로 (제목2부터 쓰는 문서도 맨 앞에서 시작)
export function outlineIndent(items: OutlineItem[], item: OutlineItem): number {
  const top = Math.min(...items.map((i) => i.level));
  return item.level - top;
}

// 화면 위쪽 기준선을 지난 마지막 제목 = 지금 읽고 있는 부분 (아무 제목도 안 지났으면 첫 제목)
export function activeOutlineId(tops: { id: string; top: number }[], line: number): string | null {
  let active: string | null = tops[0]?.id ?? null;
  for (const t of tops) {
    if (t.top <= line) active = t.id;
  }
  return active;
}
