import { createBackendClient } from "./backendClient.js";
import { loadConfig } from "./config.js";
import { createServer } from "./createServer.js";
import { scanPendingSchedules } from "./scheduleScan.js";

// 종료 시 저장 재시도를 기다리는 최대 시간
const SHUTDOWN_TIMEOUT_MS = 30_000;
// 일정 블록을 확인하지 않은 본문이 있는지 다시 보는 간격 (첫 확인은 시작 1분 뒤)
const SCHEDULE_SCAN_INTERVAL_MS = 60 * 60_000;
const SCHEDULE_SCAN_DELAY_MS = 60_000;

const config = loadConfig();
const client = createBackendClient(config);
const server = createServer(config, client);

server.listen(config.port).then(() => {
  console.log(`[collab] ws://localhost:${config.port} 에서 대기 중`);
});

// 끝난 뒤 다음 확인을 예약해 겹쳐 돌지 않게 함
const scheduleScan = (delay: number) => {
  setTimeout(() => {
    scanPendingSchedules(client)
      .then(({ scanned, failed }) => {
        if (scanned + failed > 0) console.log(`[collab] 본문의 일정 블록 확인: ${scanned}건, 실패 ${failed}건`);
      })
      .catch((error) => console.error("[collab] 일정 블록 확인 중 오류", error))
      .finally(() => scheduleScan(SCHEDULE_SCAN_INTERVAL_MS));
  }, delay).unref();
};
scheduleScan(SCHEDULE_SCAN_DELAY_MS);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), SHUTDOWN_TIMEOUT_MS);
    });
    Promise.race([server.destroy().then(() => "done" as const), timeout])
      .then((result) => {
        if (result === "timeout") {
          // 제한 시간 안에 저장되지 못해 메모리에 남은 문서는 유실됨
          const unsaved = [...server.hocuspocus.documents.keys()];
          console.error(`[collab] 종료 제한 시간 초과, 저장되지 않은 문서: ${unsaved.join(", ") || "없음"}`);
          process.exit(1);
        }
        process.exit(0);
      })
      .catch((error) => {
        console.error("[collab] 종료 중 오류", error);
        process.exit(1);
      })
      .finally(() => clearTimeout(timer));
  });
}
