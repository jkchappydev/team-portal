import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSubTeam, createTeam, deleteTeam, listAdminTeams } from "../api/adminTeams";
import { ApiError } from "../api/client";
import { OrgTree } from "./OrgTree";

vi.mock("../api/adminTeams", async (original) => ({
  ...(await original<typeof import("../api/adminTeams")>()),
  listAdminTeams: vi.fn(), createTeam: vi.fn(), createSubTeam: vi.fn(), deleteTeam: vi.fn(),
}));

const teams = [
  { id: 1, name: "가팀", memberCount: 1, subTeams: [{ id: 11, name: "가1소속", memberCount: 0 }] },
  { id: 2, name: "나팀", memberCount: 0, subTeams: [] },
];

function renderTree() {
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OrgTree members={[{ id: 1, name: "홍길동", active: true, team: "가팀" }]} canDrag onMembersChanged={() => {}}
          renderMemberActions={() => null} />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("OrgTree 팀·소속 관리", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => cleanup());

  it("부서 추가와 팀 추가는 이름 입력 창에서 저장한다", async () => {
    vi.mocked(listAdminTeams).mockResolvedValue(teams);
    vi.mocked(createTeam).mockResolvedValue(teams);
    vi.mocked(createSubTeam).mockResolvedValue(teams);
    renderTree();
    await screen.findByText("가팀");
    // 맨 위 부서 줄과 가팀 줄에 부서원 수 (제목·소속 줄에는 표시 안 함)
    expect(screen.getByText("문화콘텐츠사업부")).toBeTruthy();
    expect(screen.getAllByText("1명")).toHaveLength(2);

    // 부서 추가·팀 추가는 부서·팀 줄 ⋯ 메뉴 안
    fireEvent.click(screen.getByRole("button", { name: "문화콘텐츠사업부 메뉴" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "하위 부서 추가" }));
    fireEvent.change(await screen.findByLabelText(/^이름/, { selector: "input" }), { target: { value: " 신설팀 " } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    await waitFor(() => expect(createTeam).toHaveBeenCalledWith("신설팀"));

    fireEvent.click(screen.getByRole("button", { name: "나팀 메뉴" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "하위 팀 추가" }));
    fireEvent.change(await screen.findByLabelText(/^이름/, { selector: "input" }), { target: { value: "나1소속" } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    await waitFor(() => expect(createSubTeam).toHaveBeenCalledWith(2, "나1소속"));
  });

  it("삭제는 확인 창을 거치고, 쓰는 곳이 있어 서버가 거절하면 그 이유를 보여 준다", async () => {
    vi.mocked(listAdminTeams).mockResolvedValue(teams);
    vi.mocked(deleteTeam).mockRejectedValue(new ApiError("INVALID_INPUT", "부서에 소속된 부서원 1명이 남아 있습니다.\n다른 부서로 이동한 후 삭제해 주세요.", 400));
    renderTree();
    await screen.findByText("가팀");
    fireEvent.click(screen.getByRole("button", { name: "가팀 메뉴" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "삭제" }));
    expect(deleteTeam).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "삭제" }));
    expect(await screen.findByText(/부서에 소속된 부서원 1명이 남아 있습니다/)).toBeTruthy();
  });
});
