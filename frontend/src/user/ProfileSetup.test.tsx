import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { updateMember } from "../api/members";
import { useCurrentUser } from "./currentUser";
import { ProfileSetup, ProfileSetupPreview } from "./ProfileSetup";

vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "운영팀", "기획팀"]), listSubTeams: vi.fn(async () => ({})) }));
vi.mock("../api/members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/members")>()), updateMember: vi.fn(),
}));
vi.mock("./currentUser", () => ({ useCurrentUser: vi.fn() }));

const me = { email: "a@example.com", status: "APPROVED" as const, memberId: 2, memberName: "홍길동", admin: true };

function renderPreview() {
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/preview/profile-setup"]}>
          <Routes>
            <Route path="/preview/profile-setup" element={<ProfileSetupPreview />} />
            <Route path="/team" element={<div>팀원 목록 화면</div>} />
            <Route path="/work-status" element={<div>근무 상황표 화면</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("최초 가입 정보 입력 미리보기", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("개발자는 화면을 보고, 시작하기를 눌러도 저장하지 않고 팀원 목록으로 돌아간다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 2, name: "홍길동", active: true, developer: true }, me });
    renderPreview();
    expect(screen.getByText("내 정보 입력")).toBeTruthy();
    expect(screen.getByText("미리보기 화면입니다. 입력해도 저장되지 않습니다.")).toBeTruthy();

    // 팀은 서버 팀 목록을 받은 뒤 고름
    await waitFor(() => expect(Array.from(document.querySelectorAll("[data-combobox-option]")).some((o) => o.textContent === "기획팀")).toBe(true));
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "기획팀")!);
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "선임")!);
    fireEvent.change(screen.getByLabelText(/^전화번호/), { target: { value: "01012345678" } });
    fireEvent.change(screen.getByLabelText(/^내선번호/), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "시작하기" }));

    expect(await screen.findByText("팀원 목록 화면")).toBeTruthy();
    expect(updateMember).not.toHaveBeenCalled();
  });

  // 이름은 선택: 비우면 구글 계정 이름 그대로(이름을 보내지 않음), 적으면 그 이름으로 저장
  it.each([
    ["", undefined],
    ["홍길순", "홍길순"],
  ])("최초 입력에서 이름 칸에 '%s'를 적고 시작하면 이름 %s로 저장한다", async (typed, saved) => {
    vi.mocked(updateMember).mockResolvedValue({ id: 2, name: saved ?? "홍길동", active: true });
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient()}>
          <ProfileSetup me={me} />
        </QueryClientProvider>
      </MantineProvider>,
    );
    const nameInput = screen.getByLabelText("이름") as HTMLInputElement;
    expect(nameInput.value).toBe("");
    expect(nameInput.placeholder).toBe("홍길동");
    expect(screen.getByText("입력하지 않으면 구글 계정 이름으로 표시됩니다.")).toBeTruthy();
    if (typed) fireEvent.change(nameInput, { target: { value: typed } });
    await waitFor(() => expect(Array.from(document.querySelectorAll("[data-combobox-option]")).some((o) => o.textContent === "기획팀")).toBe(true));
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "기획팀")!);
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "선임")!);
    fireEvent.change(screen.getByLabelText(/^전화번호/), { target: { value: "01012345678" } });
    fireEvent.change(screen.getByLabelText(/^내선번호/), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "시작하기" }));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(2, {
      ...(saved ? { name: saved } : {}),
      department: "문화콘텐츠사업부", team: "기획팀", subTeam: "", jobRank: "SENIOR", phone: "010-1234-5678", extension: "123",
    }));
  });

  it("개발자가 아니면 근무 상황표로 보낸다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 2, name: "홍길동", active: true, admin: true }, me });
    renderPreview();
    expect(await screen.findByText("근무 상황표 화면")).toBeTruthy();
  });
});
