import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSubTeam, createTeam, deleteTeam, listAdminTeams } from "../api/adminTeams";
import { ApiError } from "../api/client";
import { useCurrentUser } from "../user/currentUser";
import { TeamsPage } from "./TeamsPage";

vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));
vi.mock("../api/adminTeams", async (original) => ({
  ...(await original<typeof import("../api/adminTeams")>()),
  listAdminTeams: vi.fn(), createTeam: vi.fn(), createSubTeam: vi.fn(), deleteTeam: vi.fn(),
}));

const teams = [
  { id: 1, name: "가팀", memberCount: 3, subTeams: [{ id: 11, name: "가1소속", memberCount: 1 }] },
  { id: 2, name: "나팀", memberCount: 0, subTeams: [] },
];

function renderPage(admin = true) {
  vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "관리자", admin }, me: { status: "APPROVED" } } as never);
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/teams"]}>
          <Routes>
            <Route path="/teams" element={<TeamsPage />} />
            <Route path="/team" element={<div>부서원 목록 화면</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("TeamsPage", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => cleanup());

  it("팀과 그 아래 소속을 부서원 수와 함께 보여 준다", async () => {
    vi.mocked(listAdminTeams).mockResolvedValue(teams);
    renderPage();
    expect(await screen.findByText("가팀")).toBeTruthy();
    expect(screen.getByText("부서원 3명")).toBeTruthy();
    expect(screen.getByText("가1소속")).toBeTruthy();
    expect(screen.getByText("소속 없음")).toBeTruthy();
  });

  it("팀 추가와 소속 추가는 이름 입력 창에서 저장한다", async () => {
    vi.mocked(listAdminTeams).mockResolvedValue(teams);
    vi.mocked(createTeam).mockResolvedValue(teams);
    vi.mocked(createSubTeam).mockResolvedValue(teams);
    renderPage();
    await screen.findByText("가팀");

    fireEvent.click(screen.getByRole("button", { name: "+ 팀 추가" }));
    fireEvent.change(await screen.findByLabelText(/^이름/, { selector: "input" }), { target: { value: " 신설팀 " } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    await waitFor(() => expect(createTeam).toHaveBeenCalledWith("신설팀"));

    fireEvent.click(screen.getAllByRole("button", { name: "+ 소속 추가" })[1]);
    fireEvent.change(await screen.findByLabelText(/^이름/, { selector: "input" }), { target: { value: "나1소속" } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    await waitFor(() => expect(createSubTeam).toHaveBeenCalledWith(2, "나1소속"));
  });

  it("삭제는 확인 창을 거치고, 쓰는 곳이 있어 서버가 거절하면 그 이유를 보여 준다", async () => {
    vi.mocked(listAdminTeams).mockResolvedValue(teams);
    vi.mocked(deleteTeam).mockRejectedValue(new ApiError("INVALID_INPUT", "부서원 3명이 이 팀에 있어 삭제할 수 없습니다. 먼저 다른 팀으로 옮겨 주세요.", 400));
    renderPage();
    await screen.findByText("가팀");
    fireEvent.click(screen.getByRole("button", { name: "가팀 메뉴" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "삭제" }));
    expect(deleteTeam).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "삭제" }));
    expect(await screen.findByText(/부서원 3명이 이 팀에 있어/)).toBeTruthy();
  });

  it("관리자가 아니면 부서원 목록으로 보낸다", async () => {
    vi.mocked(listAdminTeams).mockResolvedValue(teams);
    renderPage(false);
    expect(await screen.findByText("부서원 목록 화면")).toBeTruthy();
  });
});
