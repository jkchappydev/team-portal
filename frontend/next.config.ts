import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
// 로컬 개발 때 API·로그인 요청을 넘길 백엔드 (배포에서는 nginx가 넘김)
const BACKEND = process.env.DEV_BACKEND_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  // 배포는 정적 파일(SPA)로 내보내 지금처럼 nginx가 서빙 (Dockerfile이 dist를 복사)
  ...(isDev ? {} : { output: "export" as const, distDir: "dist" }),
  // 개발 서버는 /collab WebSocket을 넘기지 못해 협업 서버에 직접 연결 (배포는 nginx의 /collab)
  env: isDev ? { NEXT_PUBLIC_COLLAB_URL: process.env.DEV_COLLAB_URL ?? "ws://localhost:1234" } : {},
  // 정적 내보내기에서는 Next.js 이미지 최적화 서버가 없음
  images: { unoptimized: true },
  ...(isDev
    ? {
        // 개발 서버가 압축하면 실시간 알림(/api/live)을 모아 두고 보내지 않음 (배포에서는 nginx가 압축)
        compress: false,
        // 로그인 리디렉션 주소가 개발 서버 주소로 만들어지도록 Host를 바꾸지 않고 넘김
        async rewrites() {
          return [
            { source: "/api/:path*", destination: `${BACKEND}/api/:path*` },
            { source: "/oauth2/:path*", destination: `${BACKEND}/oauth2/:path*` },
            { source: "/login/oauth2/:path*", destination: `${BACKEND}/login/oauth2/:path*` },
          ];
        },
      }
    : {}),
};

export default nextConfig;
