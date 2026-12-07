import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MemberDto } from "../api/members";
import { TopBar } from "./TopBar";

// 서버를 부르는 알림·검색·설정 창은 이 테스트와 무관하므로 비움
vi.mock("../notifications/DocumentUpdatesBell", () => ({ DocumentUpdatesBell: () => null }));
vi.mock("../documents/SearchDialog", () => ({ SearchDialog: () => null }));
vi.mock("../user/ProfileSettingsModal", () => ({ ProfileSettingsModal: () => null }));
// 서버 설정의 팀 목록 (신설팀은 팀원이 아직 없음)
vi.mock("../api/teams", () => ({ listTeams: vi.fn(async () => ["개발팀", "운영팀", "신설팀"]) }));

const user: MemberDto = { id: 1, name: "홍길동", active: true, jobRank: "SENIOR" };

function renderTopBar(mobile: boolean, who: MemberDto = user) {
  render(
    <MantineProvider>
      <MemoryRouter>
        <TopBar user={who} mobile={mobile} navOpened={false} onToggleNav={vi.fn()} />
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

  it("개발자 팀 메뉴에는 팀원이 아직 없는 팀도 서버 팀 목록 그대로 나온다", async () => {
    localStorage.removeItem("portal.activeTeam");
    renderTopBar(false, { ...user, developer: true, team: "개발팀", department: "개발부" });
    fireEvent.click(screen.getByRole("button", { name: /^팀 공간 선택/ }));
    // 메뉴 전환 효과 중에는 역할 검색에서 숨김으로 보여 글자로 찾음
    expect(await screen.findByText("신설팀")).toBeTruthy();
    expect(screen.getByText("팀 페이지 이동 (관리자 전용)")).toBeTruthy();
    expect(Array.from(document.querySelectorAll("[role='menuitem']")).map((item) => item.textContent)).toEqual(["개발팀", "운영팀", "신설팀"]);
  });
});
