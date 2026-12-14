import { waitFor } from "@testing-library/react";

// 화면 테스트용: 공통 화면 진입 로딩(layout/PageGate)이 끝나 실제 화면이 그려질 때까지 기다림
export async function waitForPage() {
  await waitFor(() => {
    if (document.querySelector(".page-loading")) throw new Error("화면 진입 로딩 중");
  });
}
