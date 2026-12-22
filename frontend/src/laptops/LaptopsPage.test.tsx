import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLoan, listLaptops, listLoans, toggleReturned } from "../api/laptops";
import type { LoanDto } from "../api/laptops";
import { useCurrentUser } from "../user/currentUser";
import { LaptopsPage } from "./LaptopsPage";
import { pickDate } from "../layout/pickDate.testutil";

vi.mock("../api/laptops", async (original) => ({
  ...(await original<typeof import("../api/laptops")>()),
  listLaptops: vi.fn(), listLoans: vi.fn(), createLoan: vi.fn(), updateLoan: vi.fn(), deleteLoan: vi.fn(), toggleReturned: vi.fn(),
}));
vi.mock("../api/members", async (original) => ({ ...(await original<typeof import("../api/members")>()), listMembers: vi.fn(async () => [
  { id: 1, name: "나", active: true, team: "개발부", subTeam: "플랫폼팀" }, { id: 2, name: "남", active: true, team: "운영부" },
  { id: 3, name: "직속", active: true, team: null, subTeam: null }]) }));
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "사업부"), listTeams: vi.fn(async () => ["개발부"]), listSubTeams: vi.fn(async () => ({ 개발부: ["플랫폼팀"] })) }));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));

const hour = 3_600_000;
const loan = (id: number, patch: Partial<LoanDto>): LoanDto => ({
  id, laptopId: 1, laptopName: "그램 1", startsAt: new Date(Date.now() - hour).toISOString(), endsAt: new Date(Date.now() + hour).toISOString(),
  purpose: `회의${id}`, organization: "개발부", memberId: 2, memberName: "남", memberJobRank: "SENIOR", returnedOn: null, note: null, createdBy: 2,
  createdAt: new Date().toISOString(), ...patch,
});

describe("LaptopsPage", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "나", active: true }, me: null });
    vi.mocked(listLaptops).mockResolvedValue([{ id: 1, name: "그램 1", memo: "네이비 가방" }, { id: 2, name: "그램 2", memo: null }]);
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  const renderPage = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MantineProvider><QueryClientProvider client={client}><LaptopsPage /></QueryClientProvider></MantineProvider>);
  };

  it("노트북별 지금 상태와 이 달 기록을 보여 주고, 반납하기는 확인 후 처리한다", async () => {
    vi.mocked(listLoans).mockResolvedValue([loan(1, {})]);
    vi.mocked(toggleReturned).mockResolvedValue(loan(1, { returnedOn: "2026-12-07" }));
    renderPage();

    expect(await screen.findByText("사용 중")).toBeTruthy();
    expect(screen.getByText("예약 없음")).toBeTruthy();
    const row = (await screen.findByText("회의1")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: "반납하기" }));
    // 확인 창을 거쳐야 반납
    const confirm = await screen.findByRole("dialog", { name: "지금 반납하시겠습니까?" });
    expect(toggleReturned).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "반납하기" }));
    await waitFor(() => expect(toggleReturned).toHaveBeenCalledWith(1));
  });

  it("사용 가능한 노트북 카드를 누르면 그 노트북이 골라진 예약 창이 열리고, 사용 중인 카드는 누를 수 없다", async () => {
    vi.mocked(listLoans).mockResolvedValue([loan(1, {})]);
    renderPage();

    // 사용 중(그램 1)은 버튼이 아님
    await screen.findByText("사용 중");
    expect(screen.queryByRole("button", { name: "그램 1 사용 중" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "그램 2 사용 가능" }));
    const dialog = await screen.findByRole("dialog", { name: "노트북 예약" });
    const laptopInput = within(dialog).getAllByLabelText(/^노트북/).find((el) => el.tagName === "INPUT") as HTMLInputElement;
    expect(laptopInput.value).toBe("그램 2");
  });

  it("다른 사람이 등록한 예약은 수정·삭제 메뉴가 없고, 새 예약은 담당자를 고른 팀 사람 중에서 직접 고른다", async () => {
    vi.mocked(listLoans).mockResolvedValue([loan(1, {})]);
    vi.mocked(createLoan).mockResolvedValue(loan(2, {}));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "회의1 메뉴" }));
    expect(await screen.findByText("등록한 사람·담당자만 고칠 수 있습니다")).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "예약 수정" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "예약하기" }));
    const dialog = await screen.findByRole("dialog", { name: "노트북 예약" });
    fireEvent.change(within(dialog).getByLabelText(/^내용/), { target: { value: " 주간 회의 " } });
    // 주관부서/팀은 목록에서 골라야 예약할 수 있음
    // 담당자는 주관부서/팀을 고르기 전엔 비어 있고 고를 수 없음
    const memberInput = () => within(dialog).getAllByLabelText(/^담당자/).find((el) => el.tagName === "INPUT") as HTMLInputElement;
    expect(memberInput().disabled).toBe(true);
    expect(memberInput().value).toBe("");
    expect(within(dialog).getByRole("button", { name: "예약" }).hasAttribute("disabled")).toBe(true);
    await waitFor(() => expect(Array.from(document.querySelectorAll("[data-combobox-option]")).some((o) => o.textContent === "플랫폼팀")).toBe(true));
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "플랫폼팀")!);
    // 고른 팀 사람만 담당자로 나오고, 기본으로 고른 사람은 없음
    await waitFor(() => expect(memberInput().disabled).toBe(false));
    expect(memberInput().value).toBe("");
    await waitFor(() => expect(Array.from(document.querySelectorAll("[data-combobox-option]")).map((o) => o.textContent)).not.toContain("남"));
    fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === "나")!);
    fireEvent.click(within(dialog).getByRole("button", { name: "예약" }));
    await waitFor(() => expect(createLoan).toHaveBeenCalledWith(expect.objectContaining({ laptopId: 1, purpose: "주간 회의", memberId: 1, organization: "플랫폼팀" })));
  });

  it("주관 부서로 사업부를 고르면 사업부 직속 인원도 담당자로 고를 수 있다", async () => {
    vi.mocked(listLoans).mockResolvedValue([]);
    vi.mocked(createLoan).mockResolvedValue(loan(2, {}));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "예약하기" }));
    const dialog = await screen.findByRole("dialog", { name: "노트북 예약" });
    fireEvent.change(within(dialog).getByLabelText(/^내용/), { target: { value: "회의" } });
    const option = (label: string) => Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === label);

    // 부서를 고르면 직속 인원은 나오지 않음
    await waitFor(() => expect(option("개발부")).toBeTruthy());
    fireEvent.click(option("개발부")!);
    await waitFor(() => expect(option("나")).toBeTruthy());
    expect(option("직속")).toBeUndefined();

    fireEvent.click(option("사업부")!);
    await waitFor(() => expect(option("직속")).toBeTruthy());
    expect(option("남")).toBeTruthy();
    fireEvent.click(option("직속")!);
    fireEvent.click(within(dialog).getByRole("button", { name: "예약" }));
    await waitFor(() => expect(createLoan).toHaveBeenCalledWith(expect.objectContaining({ memberId: 3, organization: "사업부" })));
  });

  it("예약 창은 날짜·시각을 나눠 고르고, 사용 시간 버튼으로 종료 일시를 맞추며, 시작을 옮기면 종료도 같이 옮긴다", async () => {
    vi.mocked(listLoans).mockResolvedValue([loan(1, {})]);
    renderPage();
    await screen.findByRole("button", { name: "회의1 메뉴" });
    fireEvent.click(screen.getByRole("button", { name: "예약하기" }));
    const dialog = await screen.findByRole("dialog", { name: "노트북 예약" });
    // 시각은 Select 입력값, 날짜는 공통 날짜 칸(버튼)에 보이는 "YYYY-MM-DD"
    const value = (label: string) => {
      const field = within(dialog).getAllByLabelText(label).find((el) => el.tagName === "INPUT" || el.tagName === "BUTTON")!;
      return field.tagName === "INPUT" ? (field as HTMLInputElement).value : field.textContent!.trim();
    };
    // 기본은 다음 정시부터 2시간이라 2시간 버튼이 선택 상태
    const startTime = value("시작 일시 시각");
    expect(startTime).toMatch(/^\d{2}:00$/);

    fireEvent.click(within(dialog).getByRole("radio", { name: "3시간" }));
    const plus = (time: string, hours: number) => `${String((Number(time.slice(0, 2)) + hours) % 24).padStart(2, "0")}:00`;
    expect(value("종료 일시 시각")).toBe(plus(startTime, 3));

    // 시작 날짜를 하루 뒤로 옮기면 종료 날짜도 하루 뒤로 (사용 시간 유지)
    const startDate = value("시작 일시 날짜");
    const endDate = value("종료 일시 날짜");
    const nextDay = (date: string) => { const [y, m, d] = date.split("-").map(Number); const n = new Date(y, m - 1, d + 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
    await pickDate(within(dialog).getByLabelText("시작 일시 날짜"), nextDay(startDate));
    await waitFor(() => expect(value("종료 일시 날짜")).toBe(nextDay(endDate)));
    expect(value("종료 일시 시각")).toBe(plus(startTime, 3));
  });

  it("관리자만 노트북 관리 버튼이 보인다", async () => {
    vi.mocked(listLoans).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("대여 기록이 없습니다.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "노트북 관리" })).toBeNull();
  });
});
