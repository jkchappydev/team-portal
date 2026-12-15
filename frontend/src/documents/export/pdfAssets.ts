import { iconImageSrc } from "../pageIcon";
import type { ExportBlock } from "./blockModel";

// PDF에 넣을 그림 준비: react-pdf는 PNG·JPG만 넣을 수 있고 한글 글꼴에 이모지가 없어,
// 페이지 아이콘·커버를 브라우저에서 PNG 데이터로 바꿔 넘김 (실패하면 null로 그 그림만 빠짐)

// 이모지 아이콘을 화면과 같은 시스템 이모지 글꼴로 그려 PNG로
export function emojiImage(emoji: string, px = 128): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.font = `${Math.round(px * 0.82)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(emoji, px / 2, px / 2 + px * 0.04);
  return canvas.toDataURL("image/png");
}

// 내려받은 그림(웹프·GIF·SVG 포함)을 PNG 데이터로 (같은 출처 blob 주소라 캔버스가 막히지 않음)
async function blobToPng(blob: Blob, maxWidth: number): Promise<string | null> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxWidth / (image.naturalWidth || maxWidth));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((image.naturalWidth || maxWidth) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || maxWidth) * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 페이지 아이콘·커버 값(이모지, 올린 그림 att:ID, 외부 https 주소)을 PNG 데이터로
export async function pdfImage(value: string | null | undefined, maxWidth: number): Promise<string | null> {
  if (!value) return null;
  const src = iconImageSrc(value);
  if (!src) return emojiImage(value);
  try {
    const response = await fetch(src, { credentials: "same-origin", referrerPolicy: "no-referrer" });
    if (!response.ok) return null;
    return await blobToPng(await response.blob(), maxWidth);
  } catch {
    // 외부 주소가 내려받기를 막는 경우 등은 그림 없이 내보냄
    return null;
  }
}

// 그림 원래 폭(px), 읽지 못하면 null
async function naturalWidthOf(url: string): Promise<number | null> {
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image.naturalWidth || null;
  } catch {
    return null;
  }
}

// PDF용: 편집 화면에서 폭을 정하지 않은(previewWidth 없음) 이미지 블록에 원래 폭(props.naturalWidth)을 붙인 복사본
// 편집 화면은 이런 그림을 원래 픽셀 크기로 보여 주므로 PDF도 같은 비율로 줄이려면 원래 폭이 필요함
export async function attachImageWidths(blocks: ExportBlock[], measure: (url: string) => Promise<number | null> = naturalWidthOf): Promise<ExportBlock[]> {
  const widths = new Map<string, number | null>();
  const collect = (list: ExportBlock[]) => list.forEach((block) => {
    const { url, previewWidth } = block.props ?? {};
    if (block.type === "image" && typeof url === "string" && url && !(Number(previewWidth) > 0)) widths.set(url, null);
    if (block.children) collect(block.children);
  });
  collect(blocks);
  if (widths.size === 0) return blocks;
  await Promise.all([...widths.keys()].map(async (url) => widths.set(url, await measure(url))));
  const attach = (list: ExportBlock[]): ExportBlock[] => list.map((block) => {
    const children = block.children ? attach(block.children) : block.children;
    const width = block.type === "image" ? widths.get(String(block.props?.url)) : null;
    return width ? { ...block, props: { ...block.props, naturalWidth: width }, children } : { ...block, children };
  });
  return attach(blocks);
}
