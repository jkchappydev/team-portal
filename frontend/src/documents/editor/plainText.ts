// 글자 내용을 서식 없는 글로 (코드 블록은 서식·멘션을 담을 수 없음)
export function plainText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((item: { type?: string; text?: string; content?: unknown; props?: { name?: string } }) => {
    if (item.type === "text") return item.text ?? "";
    if (item.type === "link") return plainText(item.content);
    if (item.type === "mention") return `@${item.props?.name ?? ""}`;
    return "";
  }).join("");
}
