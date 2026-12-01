"use client";

import dynamic from "next/dynamic";
import { StrictMode } from "react";

// 기존 앱은 브라우저 전용(localStorage·window·공동 편집)이라 서버에서 미리 그리지 않음
const App = dynamic(() => import("../../src/App"), { ssr: false });

export function ClientOnly() {
  return (
    <StrictMode>
      <App />
    </StrictMode>
  );
}
