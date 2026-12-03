import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDocument } from "../api/documents";
import { AppTabBar } from "./AppTabBar";

vi.mock("../api/documents", () => ({ getDocument: vi.fn() }));
vi.mock("../api/spaces", () => ({ listSpaces: vi.fn(() => Promise.resolve([])) }));

const LONG_TITLE = "팀 포털 피드백 목록 테스트 (임시)";

describe("AppTabBar 탭 이름 툴팁", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(getDocument).mockResolvedValue({ id: 7, title: LONG_TITLE, icon: null, kind: "PAGE", home: false } as never);
  });

  // jsdom은 글자 폭을 계산하지 않으므로 잘림 여부를 직접 정함
  function setTitleWidth(scrollWidth: number, clientWidth: number) {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
  }

  function renderBar() {
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={["/documents/7"]}><AppTabBar /></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
  }

  it("이름이 잘린 탭에 마우스를 올리면 전체 이름을 툴팁으로 보여 준다", async () => {
    setTitleWidth(300, 120);
    renderBar();
    const label = await screen.findByText(LONG_TITLE);

    fireEvent.mouseEnter(label);
    expect((await screen.findByRole("tooltip", {}, { timeout: 2000 })).textContent).toBe(LONG_TITLE);
    // 마우스를 빼면 닫힘
    fireEvent.mouseLeave(label);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("이름이 다 보이는 탭은 툴팁을 띄우지 않는다", async () => {
    setTitleWidth(120, 120);
    renderBar();
    const label = await screen.findByText(LONG_TITLE);

    fireEvent.mouseEnter(label);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
