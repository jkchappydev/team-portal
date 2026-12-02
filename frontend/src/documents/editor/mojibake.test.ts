import { describe, expect, it } from "vitest";
import { fixMojibake } from "./mojibake";

describe("fixMojibake", () => {
  it("UTF-8을 Windows 서유럽 인코딩으로 읽어 깨진 글자를 되돌린다", () => {
    expect(fixMojibake("â€¢ PDF 목록")).toBe("• PDF 목록");
    expect(fixMojibake("ì•ˆë…•í•˜ì„¸ìš”")).toBe("안녕하세요");
    expect(fixMojibake("Itâ€™s â€œokâ€\u009d")).toBe("It’s “ok”");
    expect(fixMojibake("cafÃ©")).toBe("café");
  });

  it("깨진 글자가 아니면 그대로 둔다", () => {
    for (const text of ["안녕하세요", "• 목록", "café", "naïve Ö", "© 2026", "Â"]) {
      expect(fixMojibake(text)).toBe(text);
    }
  });
});
