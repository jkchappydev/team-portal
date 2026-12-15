import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MemberDto } from "../api/members";
import { TopBar } from "./TopBar";

// 서버를 부르는 알림·검색·설정 창은 이 테스트와 무관하므로 비움
vi.mock("../notifications/DocumentUpdatesBell", () => ({ DocumentUpdatesBell: () => null }));
vi.mock("../documents/SearchDialog", () => ({ SearchDialog: () => null }));
vi.mock("../user/ProfileSettingsModal", () => ({ ProfileSettingsModal: () => null }));
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "문화콘텐츠기획부"]), listSubTeams: vi.fn(async () => ({})) }));

const user: MemberDto = { id: 1, name: "홍길동", active: true, jobRank: "SENIOR" };

function renderTopBar(mobile: boolean, who: MemberDto = user) {
  render(
    <QueryClientProvider client={new QueryClient()}><MantineProvider>
      <MemoryRouter>
        <TopBar user={who} mobile={mobile} navOpened={false} onToggleNav={vi.fn()} />
      </MemoryRouter>
    </MantineProvider></QueryClientProvider>,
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

  // 팀 이름을 바꾸기 전에 골라 둔 팀("개발팀")은 서버가 거절하므로 지우고 내 팀으로 돌아감
  it("브라우저에 골라 둔 팀이 지금 팀 목록에 없으면 선택을 지운다", async () => {
    // 조직 개편 등으로 지금 팀 목록에서 사라진 예전 팀 이름
    localStorage.setItem("portal.activeTeam", "예전팀");
    renderTopBar(false, { ...user, developer: true, team: "개발팀" });
    await waitFor(() => expect(localStorage.getItem("portal.activeTeam")).toBeNull());
  });

  it("지금 팀 목록에 있는 팀은 그대로 둔다", async () => {
    localStorage.setItem("portal.activeTeam", "문화콘텐츠기획부");
    renderTopBar(false, { ...user, developer: true, team: "개발팀" });
    await new Promise((r) => setTimeout(r, 20));
    expect(localStorage.getItem("portal.activeTeam")).toBe("문화콘텐츠기획부");
    localStorage.removeItem("portal.activeTeam");
  });

  it("팀 이름 옆에 상위 부서를 따로 보인다 (좁은·넓은 화면 같음)", async () => {
    renderTopBar(true, { ...user, team: "개발팀", department: "사업부" });
    const link = screen.getByRole("link", { name: "개발팀 (사업부)" });
    expect([...link.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["개발팀", "사업부"]);
    cleanup();
    renderTopBar(false, { ...user, team: "개발팀", department: "사업부" });
    expect([...screen.getByRole("link", { name: "개발팀 (사업부)" }).querySelectorAll("p")].map((p) => p.textContent)).toEqual(["개발팀", "사업부"]);
  });

});
