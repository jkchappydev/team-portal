import { withSyncedDocument } from "../collabSession";
import type { ExportBlock } from "./blockModel";

export type ExportFormat = "pdf" | "html" | "markdown";

export const EXPORT_FORMATS: { value: ExportFormat; label: string; extension: string }[] = [
  { value: "pdf", label: "PDF", extension: "pdf" },
  { value: "html", label: "HTML", extension: "html" },
  { value: "markdown", label: "Markdown", extension: "md" },
];

// 파일 이름에 쓸 수 없는 글자를 바꾸고 비어 있으면 기본 이름
export function exportFileName(title: string, format: ExportFormat): string {
  const base = title.replace(/[\\/:*?"<>|]/g, "_").trim() || "제목 없음";
  const extension = EXPORT_FORMATS.find((f) => f.value === format)?.extension ?? format;
  return `${base}.${extension}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// 협업 서버에서 본문을 받아 블록으로 변환 (편집기를 열지 않은 사이드바에서도 동작)
async function loadDocument(documentId: number) {
  const { yXmlFragmentToBlocks } = await import("@blocknote/core/yjs");
  return withSyncedDocument(documentId, ({ editor, fragment }) => ({
    editor,
    blocks: yXmlFragmentToBlocks(editor, fragment),
  }));
}

// 한글 글꼴(Pretendard)은 PDF를 만들 때 한 번만 등록
// woff(압축 형식)는 react-pdf가 글자를 배치할 때마다 풀어 읽어 3쪽 문서도 6초 넘게 화면이 멈췄음 → 압축 없는 otf 사용 (0.1초 수준)
let fontsReady: Promise<void> | null = null;

function registerFonts(): Promise<void> {
  fontsReady ??= Promise.all([
    import("@react-pdf/renderer"),
    import("./PdfDocument"),
  ]).then(([{ Font }, { PDF_FONT }]) => {
    // 글꼴 파일은 개발·빌드 시작 때 public/fonts로 복사됨 (scripts/copy-pdf-fonts.mjs)
    Font.register({
      family: PDF_FONT,
      fonts: [{ src: "/fonts/Pretendard-Regular.otf", fontWeight: 400 }, { src: "/fonts/Pretendard-Bold.otf", fontWeight: 700 }],
    });
    // 띄어쓰기 없이 긴 글자(주소 등)만 아무 곳에서나 줄을 바꾸고, 그 외에는 단어 단위로 줄바꿈
    Font.registerHyphenationCallback((word) => (word.length > 15 ? Array.from(word) : [word]));
  });
  return fontsReady;
}

async function toPdf(title: string, blocks: ExportBlock[], icon?: string | null, cover?: string | null): Promise<Blob> {
  await registerFonts();
  const [{ pdf }, { PdfDocument }, { attachMermaidImages }, { pdfImage, attachImageWidths }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("./PdfDocument"),
    import("./mermaidExport"),
    import("./pdfAssets"),
  ]);
  // 아이콘은 2배 해상도(44pt → 128px), 커버는 쪽 폭(595pt)의 2배까지
  const [iconImage, coverImage, withDiagrams] = await Promise.all([pdfImage(icon, 128), pdfImage(cover, 1190), attachMermaidImages(blocks)]);
  // 본문 그림은 편집 화면과 같은 비율의 폭으로 (폭을 정하지 않은 그림은 원래 폭을 먼저 읽음)
  const withImageWidths = await attachImageWidths(withDiagrams);
  return pdf(<PdfDocument title={title} blocks={withImageWidths} icon={iconImage} cover={coverImage} />).toBlob();
}

// HTML은 다른 프로그램에서도 읽기 쉬운 단순한 구조로 (제목과 기본 표 테두리 포함)
function toHtml(title: string, body: string): Blob {
  const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
body { max-width: 760px; margin: 40px auto; padding: 0 16px; font-family: "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; line-height: 1.6; color: #37352f; }
table { border-collapse: collapse; } th, td { border: 1px solid #e9e9e7; padding: 4px 8px; } th { background: #f7f6f3; }
img { max-width: 100%; }
.mermaid-diagram { margin: 8px 0; text-align: center; } .mermaid-diagram svg { max-width: 100%; height: auto; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${body}
</body>
</html>
`;
  return new Blob([html], { type: "text/html;charset=utf-8" });
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

// 페이지 본문을 고른 형식의 파일로 만들어 바로 내려받기
// icon·cover: 페이지(또는 프로젝트)의 아이콘·커버 값, PDF에만 넣음
export async function exportDocument(params: {
  documentId: number; title: string; format: ExportFormat; userId: number; icon?: string | null; cover?: string | null;
}) {
  const { documentId, title, format, icon, cover } = params;
  const { editor, blocks } = await loadDocument(documentId);
  let blob: Blob;
  if (format === "pdf") {
    blob = await toPdf(title, blocks as unknown as ExportBlock[], icon, cover);
  } else if (format === "html") {
    const { addMermaidToHtml } = await import("./mermaidExport");
    blob = toHtml(title, await addMermaidToHtml(await editor.blocksToHTMLLossy(blocks), blocks as unknown as ExportBlock[]));
  } else {
    const markdown = await editor.blocksToMarkdownLossy(blocks);
    blob = new Blob([`# ${title}\n\n${markdown}`], { type: "text/markdown;charset=utf-8" });
  }
  download(blob, exportFileName(title, format));
}
