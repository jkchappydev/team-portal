import { describe, expect, it } from "vitest";
import {
  activateTab, closeTab, initialTabs, MAX_TABS, moveTab, openTab, parseTabs, syncActivePath, tabTarget,
} from "./appTabs";
import type { AppTabsState } from "./appTabs";

const state = (paths: string[], activeIndex = 0): AppTabsState => {
  const tabs = paths.map((path, i) => ({ id: `t${i}`, path }));
  return { tabs, activeId: tabs[activeIndex].id };
};
const paths = (s: AppTabsState) => s.tabs.map((tab) => tab.path);
const activePath = (s: AppTabsState) => s.tabs.find((tab) => tab.id === s.activeId)?.path;

describe("appTabs", () => {
  it("지금 탭에서 화면을 옮기면 그 탭 주소만 바뀐다", () => {
    const next = syncActivePath(state(["/main", "/trash"], 1), "/forms");
    expect(paths(next)).toEqual(["/main", "/forms"]);
  });

  it("새 탭은 지금 탭 바로 오른쪽에 열리고 그 탭으로 옮긴다", () => {
    const next = openTab(state(["/a", "/b"], 0));
    expect(paths(next)).toEqual(["/a", "/main", "/b"]);
    expect(activePath(next)).toBe("/main");
  });

  it("탭이 상한이면 새 탭을 열지 않는다", () => {
    const full = state(Array.from({ length: MAX_TABS }, (_, i) => `/p${i}`));
    expect(openTab(full)).toBe(full);
  });

  it("지금 탭을 닫으면 오른쪽 탭, 맨 끝이면 왼쪽 탭으로 옮긴다", () => {
    expect(activePath(closeTab(state(["/a", "/b", "/c"], 1), "t1"))).toBe("/c");
    expect(activePath(closeTab(state(["/a", "/b", "/c"], 2), "t2"))).toBe("/b");
    // 다른 탭을 닫으면 지금 탭 그대로
    expect(activePath(closeTab(state(["/a", "/b"], 0), "t1"))).toBe("/a");
  });

  it("마지막 탭을 닫으면 메인 탭 하나가 남는다", () => {
    expect(paths(closeTab(state(["/trash"]), "t0"))).toEqual(["/main"]);
  });

  it("끌어 놓은 자리로 순서를 바꾼다", () => {
    const s = state(["/a", "/b", "/c"]);
    expect(paths(moveTab(s, "t0", 3))).toEqual(["/b", "/c", "/a"]);
    expect(paths(moveTab(s, "t2", 0))).toEqual(["/c", "/a", "/b"]);
    expect(moveTab(s, "t1", 1)).toBe(s);
    expect(moveTab(s, "t1", 2)).toBe(s);
  });

  it("다른 탭으로 옮긴다", () => {
    expect(activePath(activateTab(state(["/a", "/b"]), "t1"))).toBe("/b");
  });

  it("저장된 탭을 읽고, 새로고침한 주소는 지금 탭에 반영한다", () => {
    const saved = JSON.stringify(state(["/a", "/b"], 1));
    const next = parseTabs(saved, "/c");
    expect(paths(next)).toEqual(["/a", "/c"]);
    expect(activePath(next)).toBe("/c");
  });

  it("깨진 저장 값은 지금 주소 하나로 시작한다", () => {
    for (const raw of [null, "{", "[]", JSON.stringify({ tabs: [{ id: 1, path: "x" }] })]) {
      expect(paths(parseTabs(raw, "/main"))).toEqual(["/main"]);
    }
    expect(paths(initialTabs("/x"))).toEqual(["/x"]);
  });

  it("주소로 탭 이름 종류를 고른다", () => {
    expect(tabTarget("/trash")).toEqual({ kind: "menu", title: "휴지통" });
    expect(tabTarget("/work-status?month=2026-12")).toEqual({ kind: "menu", title: "근무 상황표" });
    expect(tabTarget("/documents/12")).toEqual({ kind: "document", id: 12 });
    expect(tabTarget("/files/3")).toEqual({ kind: "document", id: 3 });
    expect(tabTarget("/spaces/4")).toEqual({ kind: "space", id: 4 });
    expect(tabTarget("/없음")).toEqual({ kind: "other" });
  });
});
