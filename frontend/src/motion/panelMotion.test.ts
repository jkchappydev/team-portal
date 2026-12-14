import { describe, expect, it } from "vitest";
import { startPanelEntrance } from "./panelMotion";

function page(count: number): HTMLElement {
  const root = document.createElement("div");
  for (let i = 0; i < count; i += 1) root.appendChild(panelElement());
  return root;
}

function panelElement(): HTMLElement {
  const panel = document.createElement("section");
  panel.className = "glass-panel";
  return panel;
}

function indexes(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>(".glass-panel")).map((panel) => panel.style.getPropertyValue("--enter-index"));
}

describe("startPanelEntrance", () => {
  it("칸이 있으면 바로 재생하고, 첫 칸은 지연 없이 그 뒤 칸만 차례 순번을 붙인다", () => {
    const root = page(3);
    expect(startPanelEntrance(root).immediate).toBe(true);
    expect(indexes(root)).toEqual(["0", "1", "2"]);
    expect(root.querySelector(".glass-panel")!.getAttribute("data-entering")).toBe("body");
    root.querySelectorAll(".glass-panel").forEach((panel) => expect(panel.hasAttribute("data-entering")).toBe(true));
  });

  it("같은 화면에 다시 들어오면 다시 재생한다", () => {
    const root = page(2);
    const first = startPanelEntrance(root);
    first.stop();
    expect(root.querySelector("[data-entering]")).toBeNull();
    expect(startPanelEntrance(root).immediate).toBe(true);
    expect(root.querySelectorAll("[data-entering]")).toHaveLength(2);
  });

  it("앞 재생이 남은 칸도 처음부터 다시 재생한다", () => {
    const root = page(1);
    startPanelEntrance(root);
    startPanelEntrance(root);
    const panel = root.querySelector<HTMLElement>(".glass-panel")!;
    expect(panel.hasAttribute("data-entering")).toBe(true);
    expect(panel.style.getPropertyValue("--enter-index")).toBe("0");
  });

  it("등장이 끝나면 순번과 표시를 지운다", () => {
    const root = page(1);
    startPanelEntrance(root);
    const panel = root.querySelector<HTMLElement>(".glass-panel")!;
    panel.dispatchEvent(new Event("animationend"));
    expect(panel.hasAttribute("data-entering")).toBe(false);
    expect(panel.style.getPropertyValue("--enter-index")).toBe("");
  });

  it("칸이 많으면 간격을 줄여 마지막 칸 순번이 5를 넘지 않는다", () => {
    const root = page(11);
    startPanelEntrance(root);
    const values = indexes(root).map(Number);
    expect(values[0]).toBe(0);
    expect(values[10]).toBe(5);
    expect(values[1]).toBeCloseTo(0.5);
  });

  it("칸이 6개 이하면 간격을 줄이지 않는다", () => {
    const root = page(6);
    startPanelEntrance(root);
    expect(indexes(root)).toEqual(["0", "1", "2", "3", "4", "5"]);
  });
});

describe("startPanelEntrance 늦게 나타나는 칸", () => {
  it("칸이 없으면 칸이 처음 나타나는 순간 한 번만 재생한다", async () => {
    const root = document.createElement("div");
    expect(startPanelEntrance(root).immediate).toBe(false);
    const first = root.appendChild(panelElement());
    await Promise.resolve();
    expect(first.hasAttribute("data-entering")).toBe(true);
    first.dispatchEvent(new Event("animationend"));
    // 데이터로 나중에 생긴 칸은 다시 재생하지 않음
    const later = root.appendChild(panelElement());
    await Promise.resolve();
    expect(later.hasAttribute("data-entering")).toBe(false);
  });

  it("멈추면 이후 나타난 칸은 재생하지 않는다", async () => {
    const root = document.createElement("div");
    const entrance = startPanelEntrance(root);
    entrance.stop();
    const panel = root.appendChild(panelElement());
    await Promise.resolve();
    expect(panel.hasAttribute("data-entering")).toBe(false);
  });
});

describe("startPanelEntrance 대상", () => {
  it("본문의 테두리 있는 최상위 Paper만 칸으로 보고 칸 안 Paper와 테두리 없는 Paper는 제외한다", () => {
    const main = document.createElement("main");
    main.className = "mantine-AppShell-main";
    main.innerHTML = `
      <div class="mantine-Paper-root" data-with-border="true" id="top">
        <div class="mantine-Paper-root" data-with-border="true" id="inner"></div>
      </div>
      <div class="mantine-Paper-root" id="plain"></div>`;
    document.body.appendChild(main);
    expect(startPanelEntrance(main).immediate).toBe(true);
    expect(main.querySelector("#top")!.hasAttribute("data-entering")).toBe(true);
    expect(main.querySelector("#inner")!.hasAttribute("data-entering")).toBe(false);
    expect(main.querySelector("#plain")!.hasAttribute("data-entering")).toBe(false);
    main.remove();
  });
});

describe("startPanelEntrance 최상위 내용 블록", () => {
  // jsdom은 배치를 계산하지 않아 크기가 있는 블록으로 표시
  function block(tag = "div"): HTMLElement {
    const element = document.createElement(tag);
    Object.defineProperty(element, "offsetWidth", { value: 100 });
    Object.defineProperty(element, "offsetHeight", { value: 20 });
    return element;
  }

  it("칸 밖 제목·도구 줄도 칸과 함께 화면 순서대로 재생하고, 칸을 품은 상자는 안으로 들어간다", () => {
    const root = document.createElement("div");
    const stack = root.appendChild(document.createElement("div"));
    const title = stack.appendChild(block("h2"));
    const grid = stack.appendChild(document.createElement("div"));
    const first = grid.appendChild(panelElement());
    const second = grid.appendChild(panelElement());
    const note = stack.appendChild(block("p"));
    startPanelEntrance(root);
    // 제목과 첫 칸은 지연 없이, 그 뒤만 차례로 / 첫 칸 앞 블록은 제목 등장
    expect([title, first, second, note].map((element) => element.style.getPropertyValue("--enter-index"))).toEqual(["0", "0", "1", "2"]);
    expect([title, first, second, note].map((element) => element.getAttribute("data-entering"))).toEqual(["title", "body", "body", "body"]);
    expect(grid.hasAttribute("data-entering")).toBe(false);
  });

  it("바로 재생한 뒤 데이터로 처음 그려진 칸 한 묶음은 다시 등장하지 않고 옅게 나타나기만 한다", async () => {
    const root = document.createElement("div");
    root.appendChild(panelElement());
    const grid = root.appendChild(document.createElement("div"));
    startPanelEntrance(root);
    root.querySelector<HTMLElement>(".glass-panel")!.dispatchEvent(new Event("animationend"));
    const cards = [grid.appendChild(panelElement()), grid.appendChild(panelElement())];
    await Promise.resolve();
    expect(cards.map((card) => card.getAttribute("data-entering"))).toEqual(["fade", "fade"]);
    expect(cards.map((card) => card.style.getPropertyValue("--enter-index"))).toEqual(["0", "0"]);
    const again = grid.appendChild(panelElement());
    await Promise.resolve();
    expect(again.hasAttribute("data-entering")).toBe(false);
  });

  it("부모 블록이 등장 중이면 새 칸은 따로 재생하지 않는다", async () => {
    const root = document.createElement("div");
    const list = root.appendChild(block());
    startPanelEntrance(root);
    expect(list.hasAttribute("data-entering")).toBe(true);
    const card = list.appendChild(panelElement());
    await Promise.resolve();
    expect(card.hasAttribute("data-entering")).toBe(false);
  });
});

describe("startPanelEntrance 칸이 아직 없는 화면", () => {
  it("화면 전체가 상자 하나로 잡히면 그 안의 블록 단위로 나눠 재생한다", () => {
    const root = document.createElement("div");
    const sized = (element: HTMLElement) => {
      Object.defineProperty(element, "offsetWidth", { value: 100 });
      Object.defineProperty(element, "offsetHeight", { value: 20 });
      return element;
    };
    const stack = root.appendChild(sized(document.createElement("div")));
    const title = stack.appendChild(sized(document.createElement("h2")));
    const toolbar = stack.appendChild(sized(document.createElement("div")));
    startPanelEntrance(root);
    expect(stack.hasAttribute("data-entering")).toBe(false);
    // 칸이 없으면 첫 블록이 제목(지연 없음), 그 뒤부터 차례로
    expect([title, toolbar].map((element) => element.style.getPropertyValue("--enter-index"))).toEqual(["0", "1"]);
    expect([title, toolbar].map((element) => element.getAttribute("data-entering"))).toEqual(["title", "body"]);
  });
});
