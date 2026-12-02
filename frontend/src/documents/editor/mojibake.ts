import { Fragment, Slice } from "@tiptap/pm/model";
import type { Node as PMNode } from "@tiptap/pm/model";

// Windows-1252에서 0x80~0x9F 자리에 들어간 글자 → 원래 바이트
const CP1252_HIGH: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a,
  "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97,
  "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};
const CONTINUATION = "\u0080-\u00BF" + Object.keys(CP1252_HIGH).join("");
// UTF-8 첫 바이트(0xC2~0xF4)로 읽힌 글자 + 이어지는 바이트로 읽힌 글자들
const SUSPECT = new RegExp(`[\u00C2-\u00F4][${CONTINUATION}]+`, "g");
const decoder = new TextDecoder("utf-8", { fatal: true });

function toByte(char: string): number | null {
  const code = char.charCodeAt(0);
  if (code <= 0xff) return code;
  return CP1252_HIGH[char] ?? null;
}

// UTF-8 글자를 Windows 서유럽 인코딩으로 잘못 읽어 깨진 글자(예: "â€¢" ← "•", "ì•ˆë…•" ← "안녕")를 원래 글자로 되돌림
// 묶음 전체가 올바른 UTF-8로 풀릴 때만 바꿔, 원래 그런 유럽 글자인 경우는 그대로 둠
export function fixMojibake(text: string): string {
  return text.replace(SUSPECT, (run) => {
    const bytes: number[] = [];
    for (const char of run) {
      const byte = toByte(char);
      if (byte === null) return run;
      bytes.push(byte);
    }
    try {
      return decoder.decode(new Uint8Array(bytes));
    } catch {
      return run;
    }
  });
}

function fixFragment(fragment: Fragment): Fragment {
  const nodes: PMNode[] = [];
  let changed = false;
  fragment.forEach((node) => {
    let next = node;
    if (node.isText) {
      const fixed = fixMojibake(node.text ?? "");
      if (fixed !== node.text) next = fixed ? node.type.schema.text(fixed, node.marks) : node;
    } else if (node.content.size > 0) {
      const content = fixFragment(node.content);
      if (content !== node.content) next = node.copy(content);
    }
    if (next !== node) changed = true;
    nodes.push(next);
  });
  return changed ? Fragment.fromArray(nodes) : fragment;
}

// 붙여넣는 내용의 모든 글자에서 깨진 글자를 되돌림 (바뀐 게 없으면 그대로)
export function fixMojibakeSlice(slice: Slice): Slice {
  const content = fixFragment(slice.content);
  return content === slice.content ? slice : new Slice(content, slice.openStart, slice.openEnd);
}
