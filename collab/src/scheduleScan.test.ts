import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { BackendClient } from "./backendClient.js";
import { extractSchedules } from "./extractText.js";
import { scanPendingSchedules } from "./scheduleScan.js";

// 일정 블록(blockContainer > schedule)이 든 본문, nested는 다른 블록 안에 들여쓴 블록
function docWith(ids: unknown[], nested: unknown[] = []): Y.Doc {
  const doc = new Y.Doc();
  const group = new Y.XmlElement("blockGroup");
  doc.getXmlFragment("document-store").insert(0, [group]);
  const add = (parent: Y.XmlElement, id: unknown) => {
    const container = new Y.XmlElement("blockContainer");
    const schedule = new Y.XmlElement("schedule");
    parent.insert(parent.length, [container]);
    container.insert(0, [schedule]);
    schedule.setAttribute("documentId", id as string);
  };
  ids.forEach((id) => add(group, id));
  if (nested.length > 0) {
    const container = new Y.XmlElement("blockContainer");
    const inner = new Y.XmlElement("blockGroup");
    group.insert(group.length, [container]);
    container.insert(0, [new Y.XmlElement("paragraph"), inner]);
    nested.forEach((id) => add(inner, id));
  }
  return doc;
}

afterEach(() => vi.restoreAllMocks());

describe("extractSchedules", () => {
  it("들여쓴 블록까지 일정 ID를 중복 없이 모으고 잘못된 값은 뺀다", () => {
    expect(extractSchedules(docWith([5, 5, 0, "x"], [7]))).toEqual([5, 7]);
    expect(extractSchedules(new Y.Doc())).toEqual([]);
  });
});

describe("scanPendingSchedules", () => {
  it("대기 중인 본문을 끝까지 확인하고, 실패한 본문은 건너뛰고 계속한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const firstPage = Array.from({ length: 100 }, (_, i) => i + 1);
    const completeScheduleScan = vi.fn().mockResolvedValue(undefined);
    const client = {
      fetchPendingScheduleScans: vi.fn((afterId: number) => Promise.resolve(afterId === 0 ? firstPage : [101, 102])),
      fetchScheduleScanContent: vi.fn((id: number) => {
        if (id === 2) return Promise.reject(new Error("실패"));
        return Promise.resolve(id === 102 ? Y.encodeStateAsUpdate(docWith([9])) : null);
      }),
      completeScheduleScan,
    } as unknown as BackendClient;

    expect(await scanPendingSchedules(client)).toEqual({ scanned: 101, failed: 1 });
    expect(client.fetchPendingScheduleScans).toHaveBeenLastCalledWith(100, 100);
    expect(completeScheduleScan).toHaveBeenCalledWith(102, [9]);
    expect(completeScheduleScan).toHaveBeenCalledWith(1, []);
    expect(completeScheduleScan.mock.calls.some(([id]) => id === 2)).toBe(false);
  });
});
