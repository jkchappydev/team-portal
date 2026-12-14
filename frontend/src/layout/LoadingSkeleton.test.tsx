import { MantineProvider, Table } from "@mantine/core";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { SkeletonCards, SkeletonRows, SkeletonTableRows } from "./LoadingSkeleton";

describe("공통 자리 표시", () => {
  beforeAll(() => {
    // MantineProvider가 쓰는 matchMedia가 jsdom에 없어 흉내
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  function skeletons(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLElement>(".mantine-Skeleton-root"));
  }

  it("목록 줄 자리 표시는 줄 수만큼 움직이지 않는 막대를 보이고 화면 낭독기에서는 숨긴다", () => {
    const { container } = render(<MantineProvider><SkeletonRows rows={3} /></MantineProvider>);
    const bars = skeletons(container);
    expect(bars).toHaveLength(3);
    // 정적인 막대: 반짝이는 애니메이션 없음
    expect(bars.every((bar) => !bar.hasAttribute("data-animate"))).toBe(true);
    expect(bars.every((bar) => bar.closest("[aria-hidden=true]") !== null)).toBe(true);
  });

  it("표 줄 자리 표시는 표 열 수에 맞춰 첫 칸과 나머지 칸을 채운다", () => {
    const { container } = render(
      <MantineProvider><Table><Table.Tbody><SkeletonTableRows rows={2} columns={7} /></Table.Tbody></Table></MantineProvider>,
    );
    const rows = container.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelectorAll("td")[1].getAttribute("colspan")).toBe("6");
  });

  it("카드 자리 표시는 테두리 있는 카드로 그려 다크 글래스 칸 재질이 그대로 붙는다", () => {
    const { container } = render(<MantineProvider><SkeletonCards count={2} lines={1} /></MantineProvider>);
    const cards = container.querySelectorAll(".mantine-Paper-root[data-with-border]");
    expect(cards).toHaveLength(2);
    expect(skeletons(container)).toHaveLength(4);
  });
});
