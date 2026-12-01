import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// 테스트 전용 설정 (앱 빌드·개발 서버는 Next.js)
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    exclude: ["**/node_modules/**", "**/dist/**", "**/.next/**"],
  },
});
