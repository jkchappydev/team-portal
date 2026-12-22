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

// 앱 스크립트가 아예 실행되지 못한 경우(받기 실패·문법 오류) React 오류 화면도 못 뜨므로 빈 화면 대신 안내를 띄움
// /_next/ 스크립트 오류가 났고 잠시 뒤에도 앱이 그려지지 않았을 때만 (느린 네트워크에서 잘못 뜨지 않게)
const BOOT_GUARD_SCRIPT = `(function () {
  var failed = false;
  window.addEventListener("error", function (e) {
    var t = e.target;
    var src = (t && t.tagName === "SCRIPT" && t.src) || e.filename || "";
    if (src.indexOf("/_next/") < 0) return;
    failed = true;
    // 처음 화면을 다 받은 뒤 나중에 받는 조각이 깨져도 잡히게 오류마다 다시 확인
    if (document.readyState === "complete") setTimeout(check, 3000);
  }, true);
  function check() {
    if (!failed || document.documentElement.hasAttribute("data-app-mounted")) return;
    document.body.innerHTML = '<div role="alert" style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,sans-serif;line-height:1.6;text-align:center">'
      + '<div style="max-width:360px"><p style="margin:0 0 4px;font-size:16px;font-weight:600">화면을 불러오지 못했습니다.</p>'
      + '<p style="margin:0 0 16px;font-size:14px;opacity:.7">새로고침 후에도 같으면 브라우저의 방문 기록 및 웹 사이트 데이터를 지운 뒤 다시 시도해 주세요.</p>'
      + '<button type="button" onclick="location.reload()" style="padding:8px 20px;font-size:14px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer">새로고침</button></div></div>';
  }
  window.addEventListener("load", function () { setTimeout(check, 3000); });
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_GUARD_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
