import * as Y from "yjs";
import type { BackendClient } from "./backendClient.js";
import { extractSchedules } from "./extractText.js";

const BATCH_SIZE = 100;

// 일정 블록을 확인하지 않은 본문(기능 도입 전 본문, 복제한 본문 등)을 모두 확인해 백엔드에 기록
// 한 본문이 실패해도 나머지는 계속하고, 실패한 본문은 다음 확인 때 다시 시도 (그동안 백엔드는 일정 정리를 미룸)
export async function scanPendingSchedules(client: BackendClient): Promise<{ scanned: number; failed: number }> {
  let scanned = 0;
  let failed = 0;
  let afterId = 0;
  for (;;) {
    const ids = await client.fetchPendingScheduleScans(afterId, BATCH_SIZE);
    for (const id of ids) {
      const doc = new Y.Doc();
      try {
        const state = await client.fetchScheduleScanContent(id);
        if (state) {
          Y.applyUpdate(doc, state);
        }
        await client.completeScheduleScan(id, extractSchedules(doc));
        scanned++;
      } catch (error) {
        failed++;
        console.error(`[collab] document-${id} 일정 블록 확인 실패`, error);
      } finally {
        doc.destroy();
      }
    }
    if (ids.length < BATCH_SIZE) {
      return { scanned, failed };
    }
    afterId = ids[ids.length - 1];
  }
}
