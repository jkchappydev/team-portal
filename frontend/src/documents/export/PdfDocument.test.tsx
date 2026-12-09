// @vitest-environment node
import { Font, pdf } from "@react-pdf/renderer";
import { beforeAll, describe, expect, it } from "vitest";
import type { ExportBlock } from "./blockModel";
import { PDF_FONT, PdfDocument } from "./PdfDocument";

// 실제 내보내기와 같은 한글 글꼴을 파일에서 등록
beforeAll(() => {
  // 테스트는 Node 환경에서 돌아 프로젝트 폴더 기준으로 글꼴 파일을 읽음
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  const dir = `${cwd}/node_modules/pretendard/dist/public/static`;
  Font.register({
    family: PDF_FONT,
    fonts: [
      { src: `${dir}/Pretendard-Regular.otf`, fontWeight: 400 },
      { src: `${dir}/Pretendard-Bold.otf`, fontWeight: 700 },
    ],
  });
});

const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// 제목·목록·체크리스트·인용·코드·구분선·색·링크·표(제목 행·칸 색)가 섞인 본문
const blocks: ExportBlock[] = [
  { type: "heading", props: { level: 1 }, content: [{ type: "text", text: "품의 내용" }] },
  { type: "paragraph", props: { textColor: "red" }, content: [
    { type: "text", text: "굵은 글자", styles: { bold: true } },
    { type: "text", text: " 와 " },
    { type: "link", href: "https://example.com", content: [{ type: "text", text: "링크" }] },
  ] },
  { type: "bulletListItem", content: [{ type: "text", text: "항목" }], children: [
    { type: "numberedListItem", content: [{ type: "text", text: "하위 번호" }] },
  ] },
  { type: "checkListItem", props: { checked: true }, content: [{ type: "text", text: "완료한 일" }] },
  { type: "quote", content: [{ type: "text", text: "인용" }] },
  // 콜아웃은 안의 글(하위 블록)을 담은 배경색 상자 (기본 배경도 회색)
  { type: "callout", props: { icon: "💡", backgroundColor: "gray" }, children: [
    { type: "paragraph", content: [{ type: "text", text: "주의 사항" }] },
    { type: "heading", props: { level: 2 }, content: [{ type: "text", text: "안의 제목" }] },
  ] },
  { type: "callout", props: { icon: "📌", backgroundColor: "default" }, children: [{ type: "paragraph", content: [{ type: "text", text: "배경 없음" }] }] },
  { type: "codeBlock", content: [{ type: "text", text: "const a = 1;" }] },
  // 내보내기 전에 그려 둔 Mermaid 그림(1×1 PNG)을 분할·미리보기로 넣음
  { type: "codeBlock", props: { language: "mermaid", mermaidView: "split", mermaidImage: { src: PIXEL, width: 400, height: 200 } },
    content: [{ type: "text", text: "graph TD; A-->B" }] },
  { type: "codeBlock", props: { language: "mermaid", mermaidView: "preview", mermaidImage: { src: PIXEL, width: 900, height: 300 } },
    content: [{ type: "text", text: "graph TD; A-->B" }] },
  { type: "divider" },
  // 열 묶음: 두 열을 가로로 (이미지·글)
  { type: "columnList", children: [
    { type: "column", props: { width: 1 }, children: [{ type: "image", props: { url: PIXEL } }] },
    { type: "column", props: { width: 2 }, children: [{ type: "paragraph", content: [{ type: "text", text: "오른쪽 열" }] }] },
  ] },
  { type: "table", content: {
    type: "tableContent",
    headerRows: 1,
    rows: [
      { cells: [{ type: "tableCell", props: { backgroundColor: "red" }, content: [{ type: "text", text: "항목" }] },
        [{ type: "text", text: "금액" }]] },
      { cells: [[{ type: "text", text: "서버" }], [{ type: "text", text: "1,200" }]] },
    ],
  } },
  { type: "file", props: { name: "회의록.docx" } },
];

describe("PdfDocument", () => {
  it("여러 블록이 섞인 본문으로 PDF 파일을 만든다", async () => {
    const blob = await pdf(<PdfDocument title="품의서" blocks={blocks} />).toBlob();
    const head = new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 5));

    expect(head).toBe("%PDF-");
    expect(blob.size).toBeGreaterThan(1000);
  }, 30000);

  // 화면처럼 맨 위 커버와 페이지 아이콘(PNG 데이터)도 함께 넣음
  it("커버와 아이콘 그림을 넣어도 PDF 파일을 만든다", async () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const plain = await pdf(<PdfDocument title="품의서" blocks={blocks} />).toBlob();
    const withImages = await pdf(<PdfDocument title="품의서" blocks={blocks} icon={png} cover={png} />).toBlob();

    expect(new TextDecoder().decode((await withImages.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
    expect(withImages.size).toBeGreaterThan(plain.size);
  }, 30000);
});
