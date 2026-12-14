import { describe, expect, it } from "vitest";
import { installGlassNesting } from "./glassNesting";

function panel(padding: string): HTMLElement {
  const element = document.createElement("section");
  element.className = "glass-panel";
  element.style.padding = padding;
  element.style.borderTop = "1px solid black";
  return element;
}

describe("installGlassNesting", () => {
  it("칸마다 안쪽 여백(가장 좁은 쪽 + 테두리)을 --glass-pad로 두고, 정리하면 지운다", () => {
    const root = document.createElement("div");
    const wide = root.appendChild(panel("18px 20px"));
    const compact = root.appendChild(panel("6px"));
    const stop = installGlassNesting(root);
    expect(wide.style.getPropertyValue("--glass-pad")).toBe("19px");
    expect(compact.style.getPropertyValue("--glass-pad")).toBe("7px");
    stop();
    expect(wide.style.getPropertyValue("--glass-pad")).toBe("");
  });
});
