import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { waitForPage } from "../layout/waitForPage";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { approveSignup, listSignupRequests, rejectSignup, setMemberDeveloper } from "../api/admin";
import { deleteMember, listMembers, placeMember, updateMember } from "../api/members";
import { listAdminTeams } from "../api/adminTeams";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useCurrentUser } from "../user/currentUser";
import { MembersPage } from "./MembersPage";

vi.mock("../api/admin", () => ({ listSignupRequests: vi.fn(), approveSignup: vi.fn(), rejectSignup: vi.fn(), reopenSignup: vi.fn(), setMemberAdmin: vi.fn(), setMemberDeveloper: vi.fn() }));
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "운영팀", "기획팀"]), listSubTeams: vi.fn(async () => ({})) }));
vi.mock("../api/members", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api/members")>()), listMembers: vi.fn(), updateMember: vi.fn(), moveMember: vi.fn(), placeMember: vi.fn(), deleteMember: vi.fn() }));
// 부서원 관리의 팀 › 소속 묶음 (개발팀 아래 소속 플랫폼팀)
vi.mock("../api/adminTeams", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api/adminTeams")>()), listAdminTeams: vi.fn() }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));

describe("팀원 관리", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "관리자", active: true, admin: true }, me: null });
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "기존 팀원", active: true, email: null }]);
    vi.mocked(listSignupRequests).mockResolvedValue([{ id: 5, googleName: "홍길동", email: "a@example.com", status: "PENDING", requestedAt: "2026-11-05T00:00:00Z" }]);
    vi.mocked(approveSignup).mockResolvedValue();
    vi.mocked(rejectSignup).mockResolvedValue();
    vi.mocked(updateMember).mockResolvedValue({ id: 1, name: "기존 팀원", active: false });
    vi.mocked(listAdminTeams).mockResolvedValue([
      { id: 1, name: "개발팀", memberCount: 1, subTeams: [{ id: 11, name: "플랫폼팀", memberCount: 0 }] },
    ]);
  });
  afterEach(cleanup);

  async function renderPage(mode: "manage" | "list" = "manage") {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MantineProvider>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[mode === "list" ? "/team" : "/members"]}>
            <Routes>
              <Route path="/members" element={<MembersPage />} />
              <Route path="/team" element={<MembersPage mode="list" />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    await waitForPage();
  }

  // 열린 선택 목록에서 항목 고르기 (Mantine Select는 목록을 미리 그려 둠)
  function pickOption(label: string) {
    const option = Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === label);
    expect(option).toBeTruthy();
    fireEvent.click(option!);
  }

  it("관리자는 부서·직책 없이 구글 이름을 기본값으로 새 팀원 승인만 한다", async () => {
    await renderPage();
    expect(await screen.findByDisplayValue("홍길동")).toBeTruthy();
    expect(screen.queryByLabelText("부서")).toBeNull();
    expect(screen.queryByLabelText("직책")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "승인" }));
    await waitFor(() => expect(approveSignup).toHaveBeenCalledWith(5, { newMemberName: "홍길동" }));
  });

  it("이름을 비우면 새 팀원으로 승인할 수 없다", async () => {
    await renderPage();
    fireEvent.change(await screen.findByDisplayValue("홍길동"), { target: { value: " " } });
    expect(screen.getByRole("button", { name: "승인" }).hasAttribute("disabled")).toBe(true);
  });

  it("기존 팀원과 연결은 연결되지 않은 활성 팀원만 고를 수 있다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "연결 가능", active: true, email: null },
      { id: 2, name: "이미 연결됨", active: true, email: "b@example.com" },
      { id: 3, name: "비활성", active: false, email: null },
    ]);
    await renderPage();
    await screen.findByText("연결 가능");
    fireEvent.click(screen.getByText("기존 팀원과 연결"));
    const labels = Array.from(document.querySelectorAll("[data-combobox-option]")).map((o) => o.textContent);
    expect(labels).not.toContain("이미 연결됨");
    expect(labels).not.toContain("비활성");
    pickOption("연결 가능");
    fireEvent.click(screen.getByRole("button", { name: "승인" }));
    await waitFor(() => expect(approveSignup).toHaveBeenCalledWith(5, { memberId: 1 }));
  });

  it("거절은 확인한 후 처리한다", async () => {
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "거절" }));
    expect(rejectSignup).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "거절" }));
    await waitFor(() => expect(rejectSignup).toHaveBeenCalledWith(5));
  });

  it("새 팀원을 직접 추가하는 입력은 없다", async () => {
    await renderPage();
    await screen.findByText("기존 팀원");
    expect(screen.queryByText("새 팀원")).toBeNull();
    expect(screen.queryByRole("button", { name: "추가" })).toBeNull();
  });

  it("상태 열 없이 활성 팀원 메뉴에는 다시 활성화가 없다", async () => {
    await renderPage();
    await screen.findByText("기존 팀원");
    expect(screen.queryByText("상태")).toBeNull();
    fireEvent.click(screen.getByLabelText("기존 팀원 메뉴"));
    await screen.findByText("정보 수정");
    expect(screen.queryByText("다시 활성화")).toBeNull();
  });

  it("예전에 비활성으로 바꾼 팀원은 ⋯ 메뉴에서 다시 활성화한다", async () => {
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "기존 팀원", active: false, email: null }]);
    await renderPage();
    fireEvent.click(await screen.findByLabelText("기존 팀원 메뉴"));
    fireEvent.click(await screen.findByText("다시 활성화"));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(1, { active: true }));
  });

  it("삭제했던 팀원의 재가입은 기본으로 이전 기록에 다시 연결해 승인한다", async () => {
    vi.mocked(listSignupRequests).mockResolvedValue([{
      id: 7, googleName: "이재구", email: "lee@example.com", status: "PENDING", requestedAt: "2026-11-05T00:00:00Z",
      previousMemberId: 3, previousMemberName: "이재구", previousDepartment: "개발팀", previousJobRank: "RESPONSIBLE",
    }]);
    await renderPage();
    expect(await screen.findByText("재가입")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "승인" }));
    await waitFor(() => expect(approveSignup).toHaveBeenCalledWith(7, { memberId: 3 }));
  });

  it("⋯ 메뉴의 정보 수정 창에서 이름·부서·직책·연락처를 고쳐 저장한다", async () => {
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "기존 팀원", active: true, email: null, department: "개발팀", jobRank: "SENIOR" }]);
    await renderPage();
    fireEvent.click(await screen.findByLabelText("기존 팀원 메뉴"));
    fireEvent.click(await screen.findByText("정보 수정"));
    const dialog = await screen.findByRole("dialog");
    const nameInput = within(dialog).getByLabelText("이름") as HTMLInputElement;
    expect(nameInput.value).toBe("기존 팀원");
    fireEvent.change(nameInput, { target: { value: " 새 이름 " } });
    // 팀은 부서 아래에서 고름 (서버 팀 목록을 받은 뒤)
    await waitFor(() => pickOption("운영팀"));
    // 전화번호·내선번호는 필수라 비어 있으면 저장할 수 없음
    expect(within(dialog).getByRole("button", { name: "저장" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^전화번호/), { target: { value: "01012345678" } });
    fireEvent.change(within(dialog).getByLabelText(/^내선번호/), { target: { value: "123" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(1, { name: "새 이름", department: "문화콘텐츠사업부", team: "운영팀", subTeam: "", jobRank: "SENIOR", phone: "010-1234-5678", extension: "123" }));
  });

  it("정보 수정 창에서 이름을 비우고 저장하면 이름은 보내지 않아 지금 이름이 유지된다", async () => {
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "기존 팀원", active: true, email: null, department: "개발팀", team: "개발팀", jobRank: "SENIOR", phone: "010-1111-2222", extension: "12" }]);
    await renderPage("list");
    expect(await screen.findByText("010-1111-2222")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("기존 팀원 메뉴"));
    fireEvent.click(await screen.findByText("정보 수정"));
    const dialog = await screen.findByRole("dialog");
    const nameInput = within(dialog).getByLabelText("이름") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "  " } });
    expect(nameInput.placeholder).toBe("기존 팀원");
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(1, { department: "문화콘텐츠사업부", team: "개발팀", subTeam: "", jobRank: "SENIOR", phone: "010-1111-2222", extension: "12" }));
  });

  it("⋯ 메뉴의 팀원 삭제는 확인 후 처리하고, 본인 줄에는 삭제 메뉴가 없다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "관리자", active: true, email: null, admin: true },
      { id: 2, name: "퇴사자", active: true, email: null },
    ]);
    vi.mocked(deleteMember).mockResolvedValue();
    await renderPage();
    fireEvent.click(await screen.findByLabelText("관리자 메뉴"));
    await screen.findByText("정보 수정");
    expect(screen.queryByText("팀원 삭제")).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    fireEvent.click(screen.getByLabelText("퇴사자 메뉴"));
    fireEvent.click(await screen.findByText("팀원 삭제"));
    expect(deleteMember).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(deleteMember).toHaveBeenCalledWith(2));
  });

  it("부서원 관리는 맨 위 부서 아래 팀 › 소속으로 부서원을 묶고, 팀이 없는 부서원은 부서 바로 아래(부서 직속)에 둔다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "첫째", active: true, email: null, team: "개발팀" },
      { id: 2, name: "둘째", active: true, email: null, team: "개발팀", subTeam: "플랫폼팀" },
      { id: 3, name: "셋째", active: true, email: null },
    ]);
    await renderPage();
    expect(await screen.findByText("개발팀")).toBeTruthy();
    const order = () => Array.from(document.querySelectorAll(".org-dept-row, [data-member-row], .org-head-row")).map((el) => el.textContent ?? "");
    await waitFor(() => expect(order().some((t) => t.startsWith("셋째"))).toBe(true));
    const rows = order().map((t) => t.split(/[0-9]|부서원|연락처|관리자|팀원|-|⋯/)[0]);
    expect(rows).toEqual(["문화콘텐츠사업부", "셋째", "개발팀", "첫째", "플랫폼팀", "둘째"]);
  });

  it("부서원을 다른 팀 아래로 끌어 놓으면 그 팀·소속과 순서로 옮긴다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "첫째", active: true, email: null, team: "개발팀" },
      { id: 2, name: "둘째", active: true, email: null },
    ]);
    vi.mocked(placeMember).mockResolvedValue();
    await renderPage();
    const moving = (await screen.findByText("둘째")).closest("[data-member-row]")!;
    expect(moving.hasAttribute("data-static")).toBe(false);
    const target = screen.getByText("첫째").closest(".org-member-group")!;
    const dataTransfer = { clearData: vi.fn(), setData: vi.fn(), effectAllowed: "move", dropEffect: "move" };
    fireEvent.dragStart(moving, { dataTransfer });
    fireEvent.dragOver(target, { clientY: -1, dataTransfer });
    expect(target.getAttribute("data-drop-target")).not.toBeNull();
    fireEvent.drop(target, { clientY: -1, dataTransfer });
    // 개발팀 바로 아래(소속 없음)의 맨 뒤 (테스트 환경은 끌기 좌표가 없어 묶음 끝에 놓임)
    await waitFor(() => expect(placeMember).toHaveBeenCalledWith(2, "개발팀", null, null));
  });

  it("일반 팀원은 목록을 보고 본인 정보만 고칠 수 있다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 2, name: "팀원", active: true, admin: false }, me: null });
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "김관리", active: true, email: null, admin: true },
      { id: 2, name: "팀원", active: true, email: null, department: "개발팀", jobRank: "SENIOR", phone: "010-1111-2222", extension: "12" },
    ]);
    vi.mocked(updateMember).mockResolvedValue({ id: 2, name: "팀원", active: true });
    await renderPage("list");

    expect(await screen.findByText("김관리")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "부서원 목록" })).toBeTruthy();
    expect(screen.queryByText("가입 요청")).toBeNull();
    expect(listSignupRequests).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("팀원 순서 변경")).toBeNull();
    expect(screen.queryByLabelText("김관리 메뉴")).toBeNull();

    fireEvent.click(screen.getByLabelText("팀원 메뉴"));
    fireEvent.click(await screen.findByText("정보 수정"));
    expect(screen.queryByText("관리자 권한 주기")).toBeNull();
    expect(screen.queryByText("팀원 삭제")).toBeNull();
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => pickOption("기획팀"));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(2, { name: "팀원", department: "문화콘텐츠사업부", team: "기획팀", subTeam: "", jobRank: "SENIOR", phone: "010-1111-2222", extension: "12" }));
  });

  it("관리자도 부서원 목록에서는 끌기·가입 요청 없이 본인 줄만 고친다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "관리자", active: true, email: null, admin: true },
      { id: 2, name: "팀원", active: true, email: null },
    ]);
    await renderPage("list");

    expect(await screen.findByLabelText("관리자 메뉴")).toBeTruthy();
    expect(screen.queryByText("가입 요청")).toBeNull();
    expect(screen.queryByLabelText("관리자 순서 변경")).toBeNull();
    expect(screen.queryByText("드래그하여 순서를 변경할 수 있습니다.")).toBeNull();
    expect(screen.getByLabelText("관리자 메뉴")).toBeTruthy();
    expect(screen.queryByLabelText("팀원 메뉴")).toBeNull();
    // 권한 열은 팀원 관리 화면에서만 보임
    expect(screen.queryByRole("columnheader", { name: "권한" })).toBeNull();
  });

  it("부서원 목록은 부서원 관리와 같은 트리 모양이되 보기 전용이고, 이름 옆에 이메일을 보여 준다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "기존 팀원", active: true, email: "member@example.com", department: "개발부", team: "운영팀", jobRank: "SENIOR" },
      { id: 2, name: "팀 없는 팀원", active: true, email: null, department: "개발부", jobRank: "SENIOR" },
    ]);
    await renderPage("list");
    expect(await screen.findByText("운영팀")).toBeTruthy();
    expect(screen.getAllByText("member@example.com").length).toBeGreaterThan(0);
    // 운영팀 줄 아래에 그 부서원, 부서가 없는 사람은 맨 위 사업부 줄 바로 아래
    const order = Array.from(document.querySelectorAll(".org-dept-row, .org-head-row, [data-member-row]")).map((el) => el.textContent ?? "");
    expect(order.findIndex((t) => t.startsWith("팀 없는 팀원"))).toBeLessThan(order.findIndex((t) => t.startsWith("개발팀")));
    expect(order.findIndex((t) => t.startsWith("기존 팀원"))).toBeGreaterThan(order.findIndex((t) => t.startsWith("운영팀")));
    // 부서 추가·부서명 수정 메뉴와 끌기는 없음
    expect(screen.queryByRole("button", { name: "부서 추가" })).toBeNull();
    expect(screen.queryByRole("button", { name: "운영팀 메뉴" })).toBeNull();
    expect(document.querySelector("[data-member-row][draggable=\"true\"]")).toBeNull();
    // 보기 전용 줄은 hover 효과 제외 표시
    expect(document.querySelector("[data-member-row]:not([data-static])")).toBeNull();
    expect(listAdminTeams).not.toHaveBeenCalled();
  });

  it("부서원 목록 아래에 전화기 사용법을 보여준다 (팀원 관리에는 없음)", async () => {
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "관리자", active: true, email: null, admin: true }]);
    await renderPage("list");
    expect(await screen.findByRole("heading", { name: "전화기 사용법" })).toBeTruthy();
    expect(screen.getByText("당겨받기")).toBeTruthy();
    expect(screen.getByText("**")).toBeTruthy();
    expect(screen.getByText("5 + 전화번호")).toBeTruthy();
    expect(screen.getByText("플래시 + 내선번호(3자리)")).toBeTruthy();
    cleanup();

    await renderPage("manage");
    expect(await screen.findByRole("heading", { name: "부서 관리" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "전화기 사용법" })).toBeNull();
  });

  it("관리자가 아니면 팀원 관리 주소로 와도 부서원 목록으로 보낸다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      user: { id: 2, name: "팀원", active: true, admin: false },
      me: { email: "b@example.com", status: "APPROVED", memberId: 2, memberName: "팀원", admin: false },
    });
    await renderPage("manage");
    expect(await screen.findByRole("heading", { name: "부서원 목록" })).toBeTruthy();
  });

  it("개발자 권한은 권한 칸에 개발자로 보이고 권한 변경·삭제 메뉴가 없다", async () => {
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "관리자", active: true, email: null, admin: true },
      { id: 2, name: "개발팀원", active: true, email: null, admin: true, developer: true, jobRank: "RESPONSIBLE" },
    ]);
    await renderPage();
    expect(await screen.findByText("개발자")).toBeTruthy();
    expect(screen.getByText("책임")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("개발팀원 메뉴"));
    expect(await screen.findByText("정보 수정")).toBeTruthy();
    expect(screen.queryByText("관리자 권한 제거")).toBeNull();
    expect(screen.queryByText("팀원 삭제")).toBeNull();
    // 관리자여도 개발자가 아니면 개발자 권한 메뉴가 없음
    expect(screen.queryByText("개발자 권한 제거")).toBeNull();
  });

  it("개발자는 개발팀 소속에게만 개발자 권한을 줄 수 있다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      user: { id: 1, name: "개발자", active: true, admin: true, developer: true }, me: null,
    });
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "개발자", active: true, email: null, admin: true, developer: true },
      { id: 2, name: "팀원", active: true, email: null, team: "개발팀" },
      { id: 3, name: "다른부서원", active: true, email: null, team: "운영팀" },
    ]);
    vi.mocked(setMemberDeveloper).mockResolvedValue({ id: 2, name: "팀원", active: true });
    await renderPage();
    fireEvent.click(await screen.findByLabelText("다른부서원 메뉴"));
    await screen.findByText("관리자 권한 주기");
    expect(screen.queryByText("개발자 권한 주기")).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(await screen.findByLabelText("팀원 메뉴"));
    fireEvent.click(await screen.findByText("개발자 권한 주기"));
    await waitFor(() => expect(setMemberDeveloper).toHaveBeenCalledWith(2, true));
  });

  it("전화번호를 목록에 보여주고 정보 수정 창에서 고친다", async () => {
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "기존 팀원", active: true, email: null, department: "개발팀", team: "개발팀", jobRank: "SENIOR", phone: "010-1111-2222", extension: "12" }]);
    await renderPage("list");
    expect(await screen.findByText("010-1111-2222")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("기존 팀원 메뉴"));
    fireEvent.click(await screen.findByText("정보 수정"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/^전화번호/), { target: { value: " 010-3333-4444 " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(1, { name: "기존 팀원", department: "문화콘텐츠사업부", team: "개발팀", subTeam: "", jobRank: "SENIOR", phone: "010-3333-4444", extension: "12" }));
  });

  it("내선번호를 목록에 보여주고 정보 수정 창에서 고친다", async () => {
    vi.mocked(listMembers).mockResolvedValue([{ id: 1, name: "기존 팀원", active: true, email: null, department: "개발팀", team: "개발팀", jobRank: "SENIOR", phone: "010-1111-2222", extension: "1234" }]);
    await renderPage("list");
    expect((await screen.findAllByText("내선 1234")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText("기존 팀원 메뉴"));
    fireEvent.click(await screen.findByText("정보 수정"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/^내선번호/), { target: { value: " 5678 " } });
    expect((within(dialog).getByLabelText(/^내선번호/) as HTMLInputElement).value).toBe("567");
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith(1, { name: "기존 팀원", department: "문화콘텐츠사업부", team: "개발팀", subTeam: "", jobRank: "SENIOR", phone: "010-1111-2222", extension: "567" }));
  });

  // 좁은 화면(sm 미만)으로 보이게 matchMedia를 바꿈
  function useMobileWidth() {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    return () => { window.matchMedia = original; };
  }

  it("좁은 화면도 부서원 관리와 같은 트리로 보이고 이름 아래에 이메일·내선·전화가 나온다", async () => {
    const restore = useMobileWidth();
    vi.mocked(listMembers).mockResolvedValue([
      { id: 1, name: "가상 팀원", active: true, email: "member@example.com", department: "개발팀", jobRank: "SENIOR", extension: "331", phone: "010-0000-1111" },
    ]);
    try {
      await renderPage("list");
      // 이름 아래 줄 "내선 331 · 010-0000-1111" (전화 걸기 링크는 두지 않음)
      expect(await screen.findByText("내선 331 · 010-0000-1111")).toBeTruthy();
      expect(screen.getByText("내선 331 · 010-0000-1111").closest("a")).toBeNull();
      expect(screen.getAllByText("member@example.com").length).toBeGreaterThan(0);
      // 순서 변경 손잡이는 넓은 화면에서만
      expect(screen.queryByLabelText("가상 팀원 순서 변경")).toBeNull();
    } finally {
      restore();
    }
  });
});
