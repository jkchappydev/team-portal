import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { BlockChangeTracker } from "./blockChanges.js";

// 팀원 접속에서 온 변경처럼 보이는 출처
const by = (userId: number) => ({ source: "connection", connection: { context: { userId } } });

function block(id: string, text: string, children: Y.XmlElement[] = []): Y.XmlElement {
  const container = new Y.XmlElement("blockContainer");
  container.setAttribute("id", id);
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.insert(0, [new Y.XmlText(text)]);
  container.insert(0, [paragraph]);
  if (children.length > 0) {
    const group = new Y.XmlElement("blockGroup");
    group.insert(0, children);
    container.insert(1, [group]);
  }
  return container;
}

// 본문 루트 아래 블록 묶음 (편집기 저장 구조와 같은 모양)
function setup(ids: string[]) {
  const doc = new Y.Doc();
  const group = new Y.XmlElement("blockGroup");
  doc.transact(() => {
    doc.getXmlFragment("document-store").insert(0, [group]);
    group.insert(0, ids.map((id) => block(id, `${id} 내용`)));
  });
  let time = 1000;
  const tracker = new BlockChangeTracker(doc, () => time);
  return { doc, group, tracker, tick: (t: number) => { time = t; } };
}

function textOf(group: Y.XmlElement, index: number): Y.XmlText {
  const container = group.get(index) as Y.XmlElement;
  return (container.get(0) as Y.XmlElement).get(0) as Y.XmlText;
}

describe("BlockChangeTracker", () => {
  it("문서를 처음 불러온 변경과 출처가 팀원이 아닌 변경은 기록하지 않는다", () => {
    const { doc, group, tracker } = setup(["a", "b"]);
    doc.transact(() => textOf(group, 0).insert(0, "서버 "), { source: "local" });
    expect(tracker.take()).toEqual({ changes: [], removedIds: [] });
  });

  it("글자를 고친 블록만 수정 시각·수정자를 기록한다", () => {
    const { doc, group, tracker, tick } = setup(["a", "b"]);
    tick(2000);
    doc.transact(() => textOf(group, 1).insert(0, "추가 "), by(7));
    expect(tracker.take()).toEqual({ changes: [{ id: "b", changedAt: 2000, changedBy: 7 }], removedIds: [] });
    // 꺼낸 뒤에는 비어 있음
    expect(tracker.take().changes).toEqual([]);
  });

  it("블록 속성(배경색 등)을 바꿔도 그 블록을 기록한다", () => {
    const { doc, group, tracker } = setup(["a"]);
    doc.transact(() => (group.get(0) as Y.XmlElement).setAttribute("backgroundColor", "red"), by(3));
    expect(tracker.take().changes.map((c) => c.id)).toEqual(["a"]);
  });

  it("새로 넣은 블록은 중첩 블록까지 모두 기록한다", () => {
    const { doc, group, tracker } = setup(["a"]);
    doc.transact(() => group.insert(1, [block("n", "새 블록", [block("n1", "하위")])]), by(5));
    expect(tracker.take().changes.map((c) => c.id).sort()).toEqual(["n", "n1"]);
  });

  it("중첩 블록 안을 고치면 바깥 블록이 아니라 안쪽 블록만 기록한다", () => {
    const { doc, group, tracker } = setup([]);
    doc.transact(() => group.insert(0, [block("p", "상위", [block("c", "하위")])]));
    tracker.take();
    const child = ((group.get(0) as Y.XmlElement).get(1) as Y.XmlElement).get(0) as Y.XmlElement;
    doc.transact(() => ((child.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, "수정 "), by(2));
    expect(tracker.take().changes.map((c) => c.id)).toEqual(["c"]);
  });

  it("지운 블록은 삭제 목록으로 넘기고 수정 기록에서는 뺀다", () => {
    const { doc, group, tracker } = setup(["a", "b"]);
    doc.transact(() => textOf(group, 1).insert(0, "x"), by(1));
    doc.transact(() => group.delete(1, 1), by(1));
    expect(tracker.take()).toEqual({ changes: [], removedIds: ["b"] });
  });

  it("편집기가 내용이 같은 블록을 지웠다가 같은 ID로 다시 넣으면 수정도 삭제도 아니다", () => {
    const { doc, group, tracker } = setup(["a", "b", "c"]);
    // 가운데 블록만 고치면서 앞뒤 블록을 같은 내용으로 새로 만든 경우
    doc.transact(() => {
      group.delete(0, 3);
      group.insert(0, [block("a", "a 내용"), block("b", "b 내용 수정"), block("c", "c 내용")]);
    }, by(4));
    expect(tracker.take()).toEqual({ changes: [{ id: "b", changedAt: 1000, changedBy: 4 }], removedIds: [] });
  });

  it("같은 ID로 다시 넣었는데 내용이 다르면 수정으로 기록한다", () => {
    const { doc, group, tracker } = setup(["a", "b"]);
    doc.transact(() => {
      group.delete(0, 1);
      group.insert(1, [block("a", "a 다른 내용")]);
    }, by(4));
    const pending = tracker.take();
    expect(pending.removedIds).toEqual([]);
    expect(pending.changes.map((c) => c.id)).toEqual(["a"]);
  });

  it("고쳤다가 원래대로 되돌린 블록은 다시 수정으로 기록하지 않는다", () => {
    const { doc, group, tracker } = setup(["a"]);
    doc.transact(() => textOf(group, 0).insert(0, "x"), by(1));
    tracker.take();
    doc.transact(() => textOf(group, 0).delete(0, 1), by(1));
    expect(tracker.take().changes.map((c) => c.id)).toEqual(["a"]);
    // 같은 내용으로 다시 넣는 것만으로는 기록 없음
    doc.transact(() => {
      group.delete(0, 1);
      group.insert(0, [block("a", "a 내용")]);
    }, by(1));
    expect(tracker.take().changes).toEqual([]);
  });

  it("저장 실패로 되돌린 변경은 그 사이 새로 바뀐 기록을 덮지 않는다", () => {
    const { doc, group, tracker, tick } = setup(["a", "b"]);
    doc.transact(() => textOf(group, 0).insert(0, "1"), by(1));
    const failed = tracker.take();
    tick(5000);
    doc.transact(() => textOf(group, 0).insert(0, "2"), by(2));
    tracker.restore(failed);
    expect(tracker.take().changes).toEqual([{ id: "a", changedAt: 5000, changedBy: 2 }]);
  });
});
