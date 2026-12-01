import { createHash } from "node:crypto";
import * as Y from "yjs";

// 편집기 스키마에서 블록 하나를 감싸는 요소 (id 속성이 블록 ID)
const BLOCK = "blockContainer";
// 편집기 본문이 저장되는 Yjs 루트 이름
const FRAGMENT = "document-store";

export interface BlockChange {
  id: string;
  // 마지막으로 바뀐 시각 (epoch ms)
  changedAt: number;
  changedBy: number;
}

export interface PendingBlockChanges {
  changes: BlockChange[];
  removedIds: string[];
}

type AnyType = Y.AbstractType<unknown>;

// 트랜잭션 출처가 팀원 접속이면 그 팀원 ID (서버 내부 변경·로드는 null)
function editorOf(origin: unknown): number | null {
  if (typeof origin !== "object" || origin === null) {
    return null;
  }
  const source = origin as { source?: string; connection?: { context?: { userId?: unknown } } };
  const userId = source.source === "connection" ? source.connection?.context?.userId : undefined;
  return typeof userId === "number" ? userId : null;
}

function isBlock(type: unknown): type is Y.XmlElement {
  return type instanceof Y.XmlElement && type.nodeName === BLOCK;
}

// 삭제된 요소에서도 읽히도록 속성 항목의 내용을 직접 읽음 (getAttribute는 삭제된 값을 숨김)
function rawBlockId(block: Y.XmlElement): string | null {
  const item = (block as unknown as { _map: Map<string, Y.Item> })._map.get("id");
  const value = item?.content.getContent()[0];
  return typeof value === "string" && value ? value : null;
}

// 바뀐 위치를 감싸는 가장 가까운 블록 (중첩 블록이면 안쪽 블록)
function enclosingBlock(type: AnyType | null): Y.XmlElement | null {
  let current: AnyType | null = type;
  while (current) {
    if (isBlock(current)) {
      return current;
    }
    const parent = current._item?.parent;
    current = parent instanceof Y.AbstractType ? (parent as AnyType) : null;
  }
  return null;
}

// 새로 끼워 넣은 하위 트리 안의 모든 블록 (중첩 블록 포함)
function collectBlocks(type: AnyType, out: Y.XmlElement[]): void {
  if (isBlock(type)) {
    out.push(type);
  }
  forEachChildType(type, (child) => collectBlocks(child, out));
}

// 지워지지 않은 하위 타입 순회 (서버 문서의 본문 루트는 XmlFragment가 아닌 기본 타입으로 만들어질 수 있음)
function forEachChildType(type: AnyType, visit: (child: AnyType, item: Y.Item) => void): void {
  for (let item = type._start; item; item = item.right) {
    if (!item.deleted && item.content instanceof Y.ContentType) {
      visit(item.content.type as AnyType, item);
    }
  }
}

// 블록 자체 내용의 지문 (하위 블록 묶음 제외, 블록 ID 제외한 속성 포함)
// 편집기는 내용이 같은 주변 블록도 지웠다가 같은 ID로 다시 넣을 수 있어 내용으로 실제 변경을 가림
export function blockFingerprint(block: Y.XmlElement): string {
  const attrs = Object.entries(block.getAttributes())
    .filter(([key]) => key !== "id")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(";");
  const parts: string[] = [attrs];
  block.forEach((child) => {
    if (!(child instanceof Y.XmlElement && child.nodeName === "blockGroup")) {
      parts.push(child.toString());
    }
  });
  return createHash("sha1").update(parts.join("\n")).digest("base64");
}

// 문서 하나의 블록별 마지막 수정 시각·수정자를 모았다가 저장 때 한 번에 넘김
// 보는 사람 수와 관계없이 편집이 일어난 블록만 기록 (저장 요청에 함께 실음)
export class BlockChangeTracker {
  private readonly changed = new Map<string, BlockChange>();
  private readonly removed = new Set<string>();
  // 블록 ID → 마지막으로 본 내용 지문 (지운 블록도 남겨 같은 내용으로 되살리면 변경으로 보지 않음)
  private readonly fingerprints = new Map<string, string>();

  constructor(doc: Y.Doc, private readonly now: () => number = Date.now) {
    // 불러온 본문의 블록 지문을 기준으로 둠
    const root = doc.share.get(FRAGMENT) as AnyType | undefined;
    if (root) {
      const blocks: Y.XmlElement[] = [];
      forEachChildType(root, (child) => collectBlocks(child, blocks));
      for (const block of blocks) {
        const id = block.getAttribute("id");
        if (typeof id === "string" && id) {
          this.fingerprints.set(id, blockFingerprint(block));
        }
      }
    }
    doc.on("afterTransaction", (tr: Y.Transaction) => this.handle(tr));
  }

  private handle(tr: Y.Transaction): void {
    const userId = editorOf(tr.origin);
    if (userId === null || (tr.changed.size === 0 && tr.deleteSet.clients.size === 0)) {
      return;
    }
    const isNew = (item: Y.Item) => item.id.clock >= (tr.beforeState.get(item.id.client) ?? 0);

    // 지운 블록 (같은 트랜잭션에서 만들었다 지운 것은 제외, 같은 ID로 다시 넣은 블록은 아래에서 가림)
    const removedIds = new Set<string>();
    Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
      if (struct instanceof Y.Item && struct.content instanceof Y.ContentType && isBlock(struct.content.type)
        && !isNew(struct)) {
        const id = rawBlockId(struct.content.type);
        if (id) {
          removedIds.add(id);
        }
      }
    });

    const changedBlocks: Y.XmlElement[] = [];
    for (const type of tr.changed.keys()) {
      const block = enclosingBlock(type as AnyType);
      if (block && !block._item?.deleted) {
        changedBlocks.push(block);
      }
      // 이번에 새로 끼워 넣은 블록과 그 안의 중첩 블록
      forEachChildType(type as AnyType, (child, item) => {
        if (isNew(item)) {
          collectBlocks(child, changedBlocks);
        }
      });
    }

    const at = this.now();
    const present = new Set<string>();
    for (const block of changedBlocks) {
      const id = block.getAttribute("id");
      if (typeof id !== "string" || !id || present.has(id)) {
        continue;
      }
      present.add(id);
      // 다시 넣었거나 속한 위치가 바뀌었어도 내용이 같으면 수정이 아님
      const fingerprint = blockFingerprint(block);
      if (this.fingerprints.get(id) === fingerprint) {
        this.removed.delete(id);
        continue;
      }
      this.fingerprints.set(id, fingerprint);
      this.removed.delete(id);
      this.changed.set(id, { id, changedAt: at, changedBy: userId });
    }
    // 지우고 다시 넣지 않은 블록만 삭제로 기록
    for (const id of removedIds) {
      if (!present.has(id)) {
        this.changed.delete(id);
        this.removed.add(id);
      }
    }
  }

  // 저장에 실을 변경을 꺼내고 비움
  take(): PendingBlockChanges {
    const pending = { changes: [...this.changed.values()], removedIds: [...this.removed] };
    this.changed.clear();
    this.removed.clear();
    return pending;
  }

  // 저장에 실패한 변경을 되돌려 놓음 (그 사이 새로 바뀐 블록은 새 기록 유지)
  restore(pending: PendingBlockChanges): void {
    for (const change of pending.changes) {
      if (!this.changed.has(change.id) && !this.removed.has(change.id)) {
        this.changed.set(change.id, change);
      }
    }
    for (const id of pending.removedIds) {
      if (!this.changed.has(id)) {
        this.removed.add(id);
      }
    }
  }
}
