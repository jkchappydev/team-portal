import { ClientOnly } from "./client";

// 1단계: 모든 주소를 이 페이지가 받아 기존 React 앱(React Router)을 그대로 띄움
// 정적 내보내기라 index.html 하나만 만들고, 나머지 주소는 nginx가 index.html로 돌려줌
export function generateStaticParams() {
  return [{ slug: [""] }];
}

export default function Page() {
  return <ClientOnly />;
}
