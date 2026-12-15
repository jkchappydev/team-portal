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

  it("마우스로 누른 링크에서 방향키·글자 키를 눌러도 포커스를 풀어 윤곽선이 생기지 않게 한다", () => {
    for (const k of ["ArrowDown", "a", "Shift"]) {
      const link = setup();
      document.dispatchEvent(new Event("pointerdown"));
      link.focus();
      key(k);
      expect(document.activeElement).not.toBe(link);
      uninstall();
    }
  });

  it("마우스로 누른 탭·메뉴 버튼은 방향키로 이어서 조작하도록 포커스를 그대로 둔다", () => {
    document.body.innerHTML = `<button role="tab">탭</button><button aria-haspopup="menu">메뉴</button>`;
    uninstall = installEscBlur();
    for (const el of Array.from(document.querySelectorAll("button"))) {
      document.dispatchEvent(new Event("pointerdown"));
      el.focus();
      key("ArrowRight");
      expect(document.activeElement).toBe(el);
    }
  });

  it("마우스로 누른 링크에서 Enter를 누르면 포커스를 그대로 둔다", () => {
    const link = setup();
    document.dispatchEvent(new Event("pointerdown"));
    link.focus();
    key("Enter");
    expect(document.activeElement).toBe(link);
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
