import { afterEach, describe, expect, it, vi } from "vitest";
import { EDGE_ZONE, MAX_SPEED, POINTER_DRAG_ATTR, edgeSpeed, installDragAutoScroll, pickScroll } from "./dragAutoScroll";

// jsdom은 레이아웃을 계산하지 않아 크기·위치를 직접 지정
function sized(el: Element, size: { top: number; bottom: number; scrollHeight: number; clientHeight: number; scrollTop?: number }) {
  el.getBoundingClientRect = () => ({ top: size.top, bottom: size.bottom, left: 0, right: 800, width: 800,
    height: size.bottom - size.top, x: 0, y: size.top, toJSON: () => ({}) }) as DOMRect;
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: size.scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: size.clientHeight });
  (el as HTMLElement).scrollTop = size.scrollTop ?? 0;
}

describe("dragAutoScroll", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("가장자리 구간 밖이면 멈추고, 가장자리에 가까울수록 빨라지며, 넘으면 최대 속도", () => {
    expect(edgeSpeed(400, 56, 900)).toBe(0);
    expect(edgeSpeed(56 + EDGE_ZONE - 10, 56, 900)).toBeLessThan(0);
    expect(edgeSpeed(900 - EDGE_ZONE + 10, 56, 900)).toBeGreaterThan(0);
    expect(Math.abs(edgeSpeed(60, 56, 900))).toBeGreaterThan(Math.abs(edgeSpeed(100, 56, 900)));
    // 상단 바 위(가려진 곳)에 있어도 위로 최대 속도
    expect(edgeSpeed(20, 56, 900)).toBe(-MAX_SPEED);
    expect(edgeSpeed(950, 56, 900)).toBe(MAX_SPEED);
  });

  it("보이는 구간이 너무 좁으면 스크롤하지 않는다", () => {
    expect(edgeSpeed(10, 0, EDGE_ZONE)).toBe(0);
  });

  it("창 스크롤은 고정 상단 바 아래를 위 끝으로 보고, 끝까지 갔으면 그 방향으로는 스크롤하지 않는다", () => {
    document.body.innerHTML = `<header class="mantine-AppShell-header"></header><main id="m"></main>`;
    sized(document.querySelector("header")!, { top: 0, bottom: 56, scrollHeight: 56, clientHeight: 56 });
    const root = document.scrollingElement ?? document.documentElement;
    sized(root, { top: 0, bottom: 900, scrollHeight: 3000, clientHeight: 900, scrollTop: 0 });
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(900);
    document.elementFromPoint = () => document.getElementById("m");

    // 상단 바 바로 아래인데 이미 맨 위라 스크롤 없음, 아래 가장자리는 아래로
    expect(pickScroll(document, 100, 60)).toBeNull();
    expect(pickScroll(document, 100, 890)).toEqual({ el: root, speed: expect.any(Number) });
    expect(pickScroll(document, 100, 890)!.speed).toBeGreaterThan(0);
    root.scrollTop = 500;
    expect(pickScroll(document, 100, 60)!.speed).toBeLessThan(0);
  });

  it("사이드바처럼 안쪽 스크롤 영역 가장자리면 그 영역을, 끝까지 갔으면 바깥 창을 스크롤한다", () => {
    document.body.innerHTML = `<div id="side" style="overflow-y: auto"><div id="row"></div></div>`;
    const side = document.getElementById("side")!;
    sized(side, { top: 56, bottom: 900, scrollHeight: 2000, clientHeight: 844, scrollTop: 0 });
    const root = document.scrollingElement ?? document.documentElement;
    sized(root, { top: 0, bottom: 900, scrollHeight: 3000, clientHeight: 900, scrollTop: 0 });
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(900);
    document.elementFromPoint = () => document.getElementById("row");

    expect(pickScroll(document, 100, 890)!.el).toBe(side);
    side.scrollTop = 2000 - 844;
    expect(pickScroll(document, 100, 890)!.el).toBe(root);
  });

  it("끄는 동안 아래 가장자리에 머물면 계속 스크롤하고, 놓으면 멈춘다", () => {
    const root = document.scrollingElement ?? document.documentElement;
    sized(root, { top: 0, bottom: 900, scrollHeight: 3000, clientHeight: 900, scrollTop: 0 });
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(900);
    document.body.innerHTML = `<div id="m"></div>`;
    document.elementFromPoint = () => document.getElementById("m");
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const run = () => frames.splice(0).forEach((cb) => cb(0));

    const uninstall = installDragAutoScroll(window);
    const over = new Event("dragover") as DragEvent;
    Object.assign(over, { clientX: 100, clientY: 895 });
    window.dispatchEvent(over);
    run();
    run();
    expect(root.scrollTop).toBeGreaterThan(0);

    const before = root.scrollTop;
    window.dispatchEvent(new Event("drop"));
    run();
    expect(root.scrollTop).toBe(before);
    uninstall();
  });

  it("본문 블록을 마우스로 직접 끄는 동안은 mousemove로 위치를 받고, 마우스가 멈춰 있어도 계속 스크롤한다", () => {
    const root = document.scrollingElement ?? document.documentElement;
    sized(root, { top: 0, bottom: 900, scrollHeight: 3000, clientHeight: 900, scrollTop: 0 });
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(900);
    document.body.innerHTML = `<div id="m"></div>`;
    document.elementFromPoint = () => document.getElementById("m");
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    vi.spyOn(performance, "now").mockReturnValue(0);
    const run = () => frames.splice(0).forEach((cb) => cb(0));
    const uninstall = installDragAutoScroll(window);

    // 표시가 없으면 mousemove는 무시
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 100, clientY: 895 }));
    run();
    expect(root.scrollTop).toBe(0);

    document.documentElement.setAttribute(POINTER_DRAG_ATTR, "");
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 100, clientY: 895 }));
    vi.spyOn(performance, "now").mockReturnValue(5000);
    run();
    run();
    expect(root.scrollTop).toBeGreaterThan(0);

    const before = root.scrollTop;
    document.documentElement.removeAttribute(POINTER_DRAG_ATTR);
    window.dispatchEvent(new MouseEvent("mouseup"));
    run();
    expect(root.scrollTop).toBe(before);
    uninstall();
  });
});
