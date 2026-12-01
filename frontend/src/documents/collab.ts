// BlockNote가 협업 본문을 저장하는 Yjs 조각 이름 (collab 서버 텍스트 추출과 동일)
export const FRAGMENT_NAME = "document-store";

// 협업 서버 주소 (페이지와 같은 호스트의 /collab, https면 wss)
// 로컬 개발은 Next.js 개발 서버가 WebSocket을 넘기지 못해 NEXT_PUBLIC_COLLAB_URL로 협업 서버에 직접 연결
export function collabUrl(): string {
  const override = process.env.NEXT_PUBLIC_COLLAB_URL;
  if (override) return override;
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.host}/collab`;
}
