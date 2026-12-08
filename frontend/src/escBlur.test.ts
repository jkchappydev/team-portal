import { afterEach, describe, expect, it } from "vitest";
import { installEscBlur } from "./escBlur";

describe("installEscBlur", () => {
  let uninstall = () => {};
  afterEach(() => { uninstall(); document.body.innerHTML = ""; });

  const setup = () => {
    document.body.innerHTML = `<a href="/team">부서원 목록</a>`;
    uninstall = installEscBlur();
    return document.querySelector("a")!;
  };
  const key = (k: string) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

  it("마우스로 누른 링크에서 ESC를 누르면 포커스를 푼다", () => {
    const link = setup();
    document.dispatchEvent(new Event("pointerdown"));
    link.focus();
    key("Escape");
    expect(document.activeElement).not.toBe(link);
  });

  it("키보드로 옮긴 포커스는 ESC에도 그대로 둔다", () => {
    const link = setup();
    document.dispatchEvent(new Event("pointerdown"));
    key("Tab");
    link.focus();
    key("Escape");
    expect(document.activeElement).toBe(link);
  });
});
