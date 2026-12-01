import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MemberDto } from "../api/members";
import { TopBar } from "./TopBar";

// 서버를 부르는 알림·검색·설정 창은 이 테스트와 무관하므로 비움
vi.mock("../notifications/DocumentUpdatesBell", () => ({ DocumentUpdatesBell: () => null }));
vi.mock("../documents/SearchDialog", () => ({ SearchDialog: () => null }));
vi.mock("../user/ProfileSettingsModal", () => ({ ProfileSettingsModal: () => null }));

const user: MemberDto = { id: 1, name: "홍길동", active: true, jobRank: "SENIOR" };

function renderTopBar(mobile: boolean) {
  render(
    <MantineProvider>
      <MemoryRouter>
        <TopBar user={user} mobile={mobile} navOpened={false} onToggleNav={vi.fn()} />
      </MemoryRouter>
    </MantineProvider>,
  );
}

describe("TopBar", () => {
  beforeAll(() => {
    // Mantine이 사용하는 matchMedia를 jsdom에 제공
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => cleanup());

  it.each([false, true])("좁은 화면(%s)에서도 이름 옆 직책 배지를 보여 준다", (mobile) => {
    renderTopBar(mobile);
    expect(screen.getByRole("button", { name: "내 정보" }).textContent).toContain("선임");
  });
});
