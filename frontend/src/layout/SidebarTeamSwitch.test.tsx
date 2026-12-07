import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SidebarTeamSwitch } from "./SidebarTeamSwitch";

// 서버 설정의 팀 목록 (신설팀은 팀원이 아직 없음)
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "운영팀", "신설팀"]), listSubTeams: vi.fn(async () => ({})) }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: () => ({ user: { id: 1, name: "홍길동", developer: true, team: "개발팀" }, me: null }) }));

describe("SidebarTeamSwitch", () => {
  beforeAll(() => {
    // Mantine이 사용하는 matchMedia를 jsdom에 제공
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    cleanup();
    localStorage.removeItem("portal.activeTeam");
  });

  it("누르면 팀 고르는 창이 열리고, 팀원이 없는 팀도 나오며 지금 팀은 체크로 표시하고, 고르면 그 팀을 보고 창이 닫힌다", async () => {
    localStorage.removeItem("portal.activeTeam");
    render(<MantineProvider><MemoryRouter><SidebarTeamSwitch /></MemoryRouter></MantineProvider>);
    fireEvent.click(screen.getByRole("button", { name: "팀 페이지 이동" }));
    // 창 전환 효과 중에는 역할 검색에서 숨김으로 보여 글자로 찾음
    expect(await screen.findByText("신설팀")).toBeTruthy();
    expect(Array.from(document.querySelectorAll(".team-switch-option")).map((item) => item.textContent))
      .toEqual(["개발팀", "운영팀", "신설팀"]);
    // 지금 보는 팀(내 팀)에만 체크 표시
    expect(screen.getByRole("img", { name: "현재 팀" }).closest(".team-switch-option")?.textContent).toBe("개발팀");
    fireEvent.click(screen.getByText("운영팀"));
    expect(localStorage.getItem("portal.activeTeam")).toBe("운영팀");
    await waitFor(() => expect(screen.queryByText("신설팀")).toBeNull());
  });
});
