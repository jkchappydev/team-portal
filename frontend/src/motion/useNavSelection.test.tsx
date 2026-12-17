import { afterEach, describe, expect, it } from "vitest";
import { useRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { SELECTING_ATTR, useNavSelection } from "./useNavSelection";

// jsdom에는 PointerEvent가 없어 button을 붙인 마우스 이벤트로 대신함
function press(target: Element) {
  fireEvent(target, new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
}
function releaseOn(target: Element) {
  fireEvent(target, new MouseEvent("pointerup", { bubbles: true, button: 0 }));
}

// 주소 대신 active 값으로 선택된 메뉴를 정하는 사이드바 흉내
function Nav({ active, onChange }: { active: string; onChange?: (item: HTMLElement | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useNavSelection(ref, "[data-active]", active, "a[href]", onChange);
  return (
    <div ref={ref} data-testid="nav">
      {["main", "team", "trash"].map((name) => (
        <a key={name} href={`/${name}`} data-testid={name} data-active={active === name || undefined}
          onClick={(event) => event.preventDefault()}>
          {name}
          <button type="button" data-testid={`${name}-more`}>더 보기</button>
        </a>
      ))}
    </div>
  );
}

describe("useNavSelection", () => {
  afterEach(cleanup);

  it("누르는 순간 누른 메뉴를 선택으로 보이고, 주소가 바뀌어 실제로 선택되면 대기 표시를 푼다", () => {
    const { getByTestId, rerender } = render(<Nav active="main" />);
    press(getByTestId("team"));
    expect(getByTestId("team").hasAttribute(SELECTING_ATTR)).toBe(true);

    releaseOn(getByTestId("team"));
    rerender(<Nav active="team" />);
    expect(getByTestId("team").hasAttribute(SELECTING_ATTR)).toBe(false);
  });

  it("누른 메뉴가 바뀔 때마다 알려 선택 면이 바로 출발하게 하고, 취소되면 null로 알린다", () => {
    const seen: (string | null)[] = [];
    const { getByTestId } = render(<Nav active="main" onChange={(item) => seen.push(item?.dataset.testid ?? null)} />);
    press(getByTestId("team"));
    releaseOn(getByTestId("team"));
    press(getByTestId("trash"));
    releaseOn(document.body);
    expect(seen).toEqual(["team", "trash", null]);
  });

  it("빠르게 연달아 누르면 마지막 메뉴만 선택으로 보이고, 앞 화면이 늦게 반영돼도 앞 메뉴로 돌아가지 않는다", () => {
    const { getByTestId, rerender } = render(<Nav active="main" />);
    press(getByTestId("team"));
    releaseOn(getByTestId("team"));
    press(getByTestId("trash"));
    releaseOn(getByTestId("trash"));
    expect(getByTestId("team").hasAttribute(SELECTING_ATTR)).toBe(false);
    expect(getByTestId("trash").hasAttribute(SELECTING_ATTR)).toBe(true);

    // 앞서 누른 화면 주소가 먼저 반영됨: 마지막에 누른 메뉴를 그대로 선택으로 둠
    rerender(<Nav active="team" />);
    expect(getByTestId("trash").hasAttribute(SELECTING_ATTR)).toBe(true);

    rerender(<Nav active="trash" />);
    expect(getByTestId("trash").hasAttribute(SELECTING_ATTR)).toBe(false);
  });

  it("다른 곳에서 손을 떼거나 메뉴 안의 작은 버튼·이미 선택된 메뉴를 누르면 선택을 바꾸지 않는다", () => {
    const { getByTestId } = render(<Nav active="main" />);
    press(getByTestId("team"));
    releaseOn(document.body);
    expect(getByTestId("team").hasAttribute(SELECTING_ATTR)).toBe(false);

    press(getByTestId("team-more"));
    expect(getByTestId("team").hasAttribute(SELECTING_ATTR)).toBe(false);

    press(getByTestId("main"));
    expect(getByTestId("main").hasAttribute(SELECTING_ATTR)).toBe(false);
  });
});
