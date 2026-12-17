import { afterEach, describe, expect, it, vi } from "vitest";
import { installNavSpotlight } from "./navSpotlight";

// 마우스 포인터 이동 (jsdom에는 PointerEvent가 없어 pointerType을 붙인 이벤트로 대신함)
function move(target: Element, pointerType = "mouse") {
  const event = new MouseEvent("pointermove", { bubbles: true, clientX: 10, clientY: 10 });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  target.dispatchEvent(event);
}

describe("installNavSpotlight", () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("드롭다운 옵션·메뉴 항목·팀 이동 목록에도 마우스를 따라오는 반사광을 켜고, 다른 항목으로 옮기면 앞 항목은 끈다", () => {
    document.body.innerHTML = `
      <div role="listbox"><div data-combobox-option="true" id="option"><span id="label">로그인</span></div></div>
      <div class="mantine-Menu-item" id="menu"></div>
      <button class="team-switch-option" id="team"></button>`;
    stop = installNavSpotlight();
    const option = document.getElementById("option")!;
    move(document.getElementById("label")!);
    expect(option.hasAttribute("data-spotlight")).toBe(true);
    expect(option.style.getPropertyValue("--glare-x")).not.toBe("");

    move(document.getElementById("menu")!);
    expect(option.hasAttribute("data-spotlight")).toBe(false);
    expect(document.getElementById("menu")!.hasAttribute("data-spotlight")).toBe(true);

    move(document.getElementById("team")!);
    expect(document.getElementById("team")!.hasAttribute("data-spotlight")).toBe(true);
  });

  it("삭제 버튼은 사용할 수 있을 때만 반사광을 켠다", () => {
    document.body.innerHTML = `
      <button class="mantine-Button-root danger-button" id="delete"><span id="text">삭제</span></button>
      <button class="mantine-Button-root danger-button" id="off" disabled></button>`;
    stop = installNavSpotlight();
    move(document.getElementById("text")!);
    expect(document.getElementById("delete")!.hasAttribute("data-spotlight")).toBe(true);
    move(document.getElementById("off")!);
    expect(document.getElementById("off")!.hasAttribute("data-spotlight")).toBe(false);
  });

  it("작은 아이콘 버튼은 반사광을 켜고, 편집기 도구 막대·블록 옆 메뉴(+ ⠿)·사용할 수 없는 버튼은 제외한다", () => {
    document.body.innerHTML = `
      <button class="mantine-ActionIcon-root" id="more"><span id="dots">⋯</span></button>
      <button class="mantine-CloseButton-root" id="close"></button>
      <button class="mantine-ActionIcon-root" id="disabled" disabled></button>
      <div class="bn-toolbar"><button class="mantine-ActionIcon-root" id="tool"></button></div>
      <div class="bn-side-menu"><button class="mantine-ActionIcon-root bn-button" id="add"><svg id="plus"></svg></button></div>`;
    stop = installNavSpotlight();
    move(document.getElementById("dots")!);
    expect(document.getElementById("more")!.hasAttribute("data-spotlight")).toBe(true);
    move(document.getElementById("close")!);
    expect(document.getElementById("more")!.hasAttribute("data-spotlight")).toBe(false);
    expect(document.getElementById("close")!.hasAttribute("data-spotlight")).toBe(true);
    move(document.getElementById("disabled")!);
    expect(document.getElementById("disabled")!.hasAttribute("data-spotlight")).toBe(false);
    move(document.getElementById("tool")!);
    expect(document.getElementById("tool")!.hasAttribute("data-spotlight")).toBe(false);
    move(document.getElementById("plus")!);
    expect(document.getElementById("add")!.hasAttribute("data-spotlight")).toBe(false);
  });

  it("편집기 블록 선택 메뉴 항목도 같은 반사광을 켠다", () => {
    document.body.innerHTML = `<div class="bn-suggestion-menu"><div class="bn-suggestion-menu-item" id="item"><span id="title">제목 1</span></div></div>`;
    stop = installNavSpotlight();
    move(document.getElementById("title")!);
    expect(document.getElementById("item")!.hasAttribute("data-spotlight")).toBe(true);
  });

  it("사이드바 손잡이의 화살표에서도 공통 반사광을 켠다", () => {
    document.body.innerHTML = `<button class="sidebar-handle"><svg><path id="arrow" /></svg></button>`;
    stop = installNavSpotlight();
    const handle = document.querySelector(".sidebar-handle")!;
    move(document.getElementById("arrow")!);
    expect(handle.hasAttribute("data-spotlight")).toBe(true);
    move(document.body);
    expect(handle.hasAttribute("data-spotlight")).toBe(false);
  });

  it("사용할 수 없는 옵션·메뉴 항목과 터치 입력에는 반사광을 켜지 않는다", () => {
    document.body.innerHTML = `
      <div data-combobox-option="true" data-combobox-disabled="true" id="option"></div>
      <div class="mantine-Menu-item" data-disabled="true" id="menu"></div>
      <div data-combobox-option="true" id="touch"></div>`;
    stop = installNavSpotlight();
    move(document.getElementById("option")!);
    move(document.getElementById("menu")!);
    move(document.getElementById("touch")!, "touch");
    expect(document.querySelectorAll("[data-spotlight]")).toHaveLength(0);
  });
});
