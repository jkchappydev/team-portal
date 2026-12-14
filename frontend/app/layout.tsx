import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "../src/index.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  // 탭 제목은 화면의 포털 이름과 같음 (그 컴퓨터의 .env.local NEXT_PUBLIC_PORTAL_NAME으로만 바꿀 수 있음)
  title: process.env.NEXT_PUBLIC_PORTAL_NAME || "문화콘텐츠사업부",
  icons: { icon: { url: "/favicon.png", type: "image/png" } },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 모바일 가상 키보드가 열리면 화면 높이를 줄여 편집기 도구 막대가 키보드 위에 보이게 함 (BlockNote 권장)
  interactiveWidget: "resizes-content",
};

// 첫 렌더 전에 저장된 화면 테마를 적용해 깜빡임 방지
const COLOR_SCHEME_SCRIPT = `(function () {
  var scheme = "auto";
  try {
    scheme = localStorage.getItem("portal.colorScheme") || "auto";
  } catch (e) {}
  if (scheme === "auto") {
    scheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.setAttribute("data-mantine-color-scheme", scheme);
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
