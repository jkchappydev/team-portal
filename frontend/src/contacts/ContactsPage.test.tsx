import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createContact, deleteContact, listContacts, updateContact } from "../api/contacts";
import { copyText } from "../documents/clipboard";
import { showToast } from "../toast/toastStore";
import { ContactsPage } from "./ContactsPage";

vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "문화콘텐츠운영부"]) }));
vi.mock("../documents/clipboard", () => ({ copyText: vi.fn(async () => {}) }));
vi.mock("../toast/toastStore", () => ({ showToast: vi.fn() }));
vi.mock("../api/contacts", () => ({
  CONTACTS_KEY: ["contacts"],
  listContacts: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  deleteContact: vi.fn(),
}));

const hong = { id: 1, name: "홍길동", company: "가나출판", email: "hong@example.com", phone: "010-1234-5678", phone2: "02-555-1234", project: "교과서 개발, 전자책", memo: "오전에만 통화 가능", color: "#2f9e44", updatedAt: "2026-11-17T03:00:00Z", registrationTeam: "개발팀" };
const kim = { id: 2, name: "김철수", company: "다라인쇄", email: null, phone: null, phone2: null, project: null, memo: null, color: null, updatedAt: "2026-10-02T03:00:00Z", registrationTeam: null };

describe("ContactsPage", () => {
  beforeAll(() => {
    // 메모 칸 자동 높이(react-textarea-autosize)가 쓰는 글꼴 API가 jsdom에 없어 흉내
    if (!document.fonts) {
      Object.defineProperty(document, "fonts", { value: { addEventListener() {}, removeEventListener() {} }, configurable: true });
    }
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(listContacts).mockResolvedValue([hong, kim]);
    localStorage.clear();
  });
  afterEach(cleanup);

  function renderPage() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<MantineProvider><QueryClientProvider client={client}><ContactsPage /></QueryClientProvider></MantineProvider>);
  }

  it("받기 전에는 빈 목록·'없습니다' 안내·인원 수 대신 공통 로딩 표시만 보이고, 받으면 실제 카드로 바뀐다", async () => {
    let resolve!: (value: Awaited<ReturnType<typeof listContacts>>) => void;
    vi.mocked(listContacts).mockReturnValue(new Promise((done) => { resolve = done; }));
    renderPage();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("외부 연락처")).toBeNull();
    expect(screen.queryByText("등록된 연락처가 없습니다.")).toBeNull();
    expect(screen.queryByText("0명")).toBeNull();
    resolve([hong, kim]);
    expect(await screen.findByText("홍길동")).toBeTruthy();
    expect(screen.getByText("2명")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("명함 카드에서 이메일을 복사하고 전화번호는 바로 연결한다", async () => {
    renderPage();
    expect(await screen.findByText("홍길동")).toBeTruthy();
    expect(screen.getByText("가나출판")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `${hong.email} 복사` }));
    expect(copyText).toHaveBeenCalledWith(hong.email);
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("이메일 주소를 복사했습니다"));
    expect(screen.getByText("010-1234-5678").closest("a")!.getAttribute("href")).toBe("tel:010-1234-5678");
    expect(screen.getByText("교과서 개발, 전자책")).toBeTruthy();
    // 전화번호 2와 메모도 카드에 보임
    expect(screen.getByText("02-555-1234").closest("a")!.getAttribute("href")).toBe("tel:02-555-1234");
    expect(screen.getByText("오전에만 통화 가능")).toBeTruthy();
    // 카드마다 최종 수정일
    expect(screen.getByText("최종 수정일 : 2026-11-17")).toBeTruthy();
    expect(screen.getByText("최종 수정일 : 2026-10-02")).toBeTruthy();
    expect(screen.getByText("개발팀", { exact: true })).toBeTruthy();
    expect(screen.queryByText("등록팀 : 개발팀")).toBeNull();
  });

  it("한 줄 보기로 바꾸면 카드 내용 전부를 연락처마다 한 줄에 보이고, 고른 보기를 기억한다", async () => {
    renderPage();
    await screen.findByText("홍길동");
    expect(screen.queryByRole("table", { name: "외부 연락처 목록" })).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "한 줄" }));

    const table = screen.getByRole("table", { name: "외부 연락처 목록" });
    const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tbody tr"));
    // 이름 가나다순 그대로 (김철수, 홍길동)
    expect(rows.map((row) => row.querySelectorAll("td")[0].textContent)).toEqual(["김김철수", "홍홍길동"]);
    // 카드 내용 전부를 입력 창 순서대로 한 줄에 (이름·업체·이메일·전화번호 1·2·관련 프로젝트·메모·최종 수정일)
    const cells = Array.from(rows[1].querySelectorAll("td")).map((cell) => cell.textContent);
    expect(cells.slice(1, 9)).toEqual(["가나출판", "hong@example.com", "010-1234-5678", "02-555-1234", "교과서 개발, 전자책", "오전에만 통화 가능", "개발팀", "2026-11-17"]);
    expect(screen.getByRole("columnheader", { name: "등록팀" })).toBeTruthy();
    expect(rows[0].querySelectorAll("td")[7].textContent).toBe("-");
    const links = Array.from(rows[1].querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(links).toEqual(["tel:010-1234-5678", "tel:02-555-1234"]);
    fireEvent.click(within(rows[1]).getByRole("button", { name: `${hong.email} 복사` }));
    expect(copyText).toHaveBeenCalledWith(hong.email);
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("이메일 주소를 복사했습니다"));
    expect(screen.queryByRole("dialog")).toBeNull();
    // 빈 값은 -
    expect(Array.from(rows[0].querySelectorAll("td")).map((cell) => cell.textContent).slice(2, 7)).toEqual(["-", "-", "-", "-", "-"]);
    expect(localStorage.getItem("contacts-view")).toBe("list");

    // 다시 열어도 한 줄 보기
    cleanup();
    renderPage();
    expect(await screen.findByRole("table", { name: "외부 연락처 목록" })).toBeTruthy();
  });

  it("한 줄 보기에서도 ⋯ 메뉴로 수정 창을 연다", async () => {
    localStorage.setItem("contacts-view", "list");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "홍길동 메뉴" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "연락처 수정" }));
    expect(await screen.findByDisplayValue("가나출판")).toBeTruthy();
  });

  it("한 줄 보기에서 줄을 누르면 메모 등 전체 내용을 보여 주고, 거기서 수정 창으로 간다", async () => {
    localStorage.setItem("contacts-view", "list");
    vi.mocked(listContacts).mockResolvedValue([{ ...hong, memo: "오전에만 통화 가능\n오후에는 문자로 연락" }, kim]);
    renderPage();
    fireEvent.click((await screen.findByText("홍길동")).closest("tr")!);
    const detail = await screen.findByRole("dialog");
    expect(within(detail).getByText(/오후에는 문자로 연락/)).toBeTruthy();
    expect(within(detail).getByText("개발팀")).toBeTruthy();
    vi.mocked(copyText).mockRejectedValueOnce(new Error("클립보드 오류"));
    fireEvent.click(within(detail).getByRole("button", { name: `${hong.email} 복사` }));
    expect(copyText).toHaveBeenCalledWith(hong.email);
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("이메일 주소를 복사하지 못했습니다"));
    fireEvent.click(within(detail).getByRole("button", { name: "연락처 수정" }));
    expect(await screen.findByDisplayValue("가나출판")).toBeTruthy();
  });

  it("검색하면 업체·프로젝트·전화번호 숫자·등록팀으로 거른다", async () => {
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.change(screen.getByLabelText("연락처 검색"), { target: { value: "개발팀" } });
    expect(screen.getByText("홍길동")).toBeTruthy();
    expect(screen.queryByText("김철수")).toBeNull();
    fireEvent.change(screen.getByLabelText("연락처 검색"), { target: { value: "교과서" } });
    expect(screen.queryByText("김철수")).toBeNull();
    fireEvent.change(screen.getByLabelText("연락처 검색"), { target: { value: "01012345678" } });
    expect(screen.getByText("홍길동")).toBeTruthy();
    // 전화번호 2 숫자와 메모로도 찾음
    fireEvent.change(screen.getByLabelText("연락처 검색"), { target: { value: "025551234" } });
    expect(screen.getByText("홍길동")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("연락처 검색"), { target: { value: "통화 가능" } });
    expect(screen.getByText("홍길동")).toBeTruthy();
    expect(screen.queryByText("김철수")).toBeNull();
    fireEvent.change(screen.getByLabelText("연락처 검색"), { target: { value: "없는 업체" } });
    expect(screen.getByText("검색 결과가 없습니다.")).toBeTruthy();
  });

  it.each([false, true])("한글 조합 중 Tab은 브라우저 기본 이동을 유지한다 (역방향: %s)", async (shiftKey) => {
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.click(screen.getByRole("button", { name: "연락처 추가" }));
    const company = await screen.findByLabelText("업체");
    company.focus();
    fireEvent.compositionStart(company);
    fireEvent.change(company, { target: { value: "가나출판" } });
    const documentKeyDown = vi.fn();
    document.addEventListener("keydown", documentKeyDown);
    try {
      expect(fireEvent.keyDown(company, { key: "Tab", shiftKey })).toBe(true);
      expect(documentKeyDown).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(company);
      expect((screen.getByLabelText("이메일") as HTMLInputElement).value).toBe("");
      fireEvent.compositionEnd(company, { data: "판" });
      fireEvent.keyDown(company, { key: "Tab", shiftKey });
      expect(documentKeyDown).toHaveBeenCalledOnce();
    } finally {
      document.removeEventListener("keydown", documentKeyDown);
    }
  });

  it.each([{ isComposing: true }, { keyCode: 229 }])("입력기의 조합 플래그로도 Tab 강제 이동을 막는다 (%j)", async (composition) => {
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.click(screen.getByRole("button", { name: "연락처 추가" }));
    const company = await screen.findByLabelText("업체");
    company.focus();
    const documentKeyDown = vi.fn();
    document.addEventListener("keydown", documentKeyDown);
    try {
      expect(fireEvent.keyDown(company, { key: "Tab", ...composition })).toBe(true);
      expect(documentKeyDown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", documentKeyDown);
    }
  });

  it("연락처를 추가하면 빈 항목은 null, 관련 프로젝트는 입력한 글 그대로, 고른 등록 팀과 함께 보낸다", async () => {
    vi.mocked(createContact).mockResolvedValue({ ...kim, id: 3, name: "이영희" });
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.click(screen.getByRole("button", { name: "연락처 추가" }));
    fireEvent.change(await screen.findByLabelText(/^이름/, { selector: "input" }), { target: { value: " 이영희 " } });
    fireEvent.change(screen.getByLabelText("전화번호 1"), { target: { value: "0212345678" } });
    fireEvent.change(screen.getByLabelText("전화번호 2"), { target: { value: "0311234567" } });
    fireEvent.change(screen.getByLabelText("메모"), { target: { value: " 평일 오후 연락 " } });
    fireEvent.change(screen.getByLabelText("관련 프로젝트"), { target: { value: " 전자책, 교과서 개발 " } });
    // 색을 고름 (다시 누르면 자동으로 돌아가므로 한 번만)
    fireEvent.click(screen.getByLabelText("색 #1971c2"));
    // 등록 팀은 처음에 "선택"이고, 고르기 전에는 추가할 수 없음
    const add = screen.getByRole("button", { name: "추가" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.click(screen.getAllByPlaceholderText("선택").find((el) => el.tagName === "INPUT")!);
    fireEvent.click(await screen.findByRole("option", { name: "문화콘텐츠운영부", hidden: true }));
    expect(add.disabled).toBe(false);
    fireEvent.click(add);

    await waitFor(() => expect(createContact).toHaveBeenCalledWith({
      name: "이영희", company: null, email: null, phone: "02-1234-5678", phone2: "031-123-4567", project: "전자책, 교과서 개발", memo: "평일 오후 연락", color: "#1971c2",
      registrationTeam: "문화콘텐츠운영부",
    }));
  });

  it("⋯ 메뉴에서 수정 창을 기존 값으로 열고 저장한다", async () => {
    vi.mocked(updateContact).mockResolvedValue(hong);
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.click(screen.getByLabelText("홍길동 메뉴"));
    fireEvent.click(await screen.findByText("연락처 수정"));
    expect((await screen.findByDisplayValue("hong@example.com"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateContact).toHaveBeenCalledWith(1, expect.objectContaining({
      name: "홍길동", company: "가나출판", project: "교과서 개발, 전자책", color: "#2f9e44",
    })));
  });

  // 닫히는 동안 내용을 유지하도록 바꿨으므로, 수정 창을 닫고 추가 창을 열면 빈 입력으로 시작해야 함
  it("수정 창을 닫은 뒤 추가 창을 열면 이전 값 없이 빈 입력으로 시작한다", async () => {
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.click(screen.getByLabelText("홍길동 메뉴"));
    fireEvent.click(await screen.findByText("연락처 수정"));
    expect(await screen.findByDisplayValue("hong@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByDisplayValue("hong@example.com")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "연락처 추가" }));
    expect(await screen.findByRole("dialog", { name: "연락처 추가" })).toBeTruthy();
    expect(screen.queryByDisplayValue("hong@example.com")).toBeNull();
    expect(screen.queryByDisplayValue("가나출판")).toBeNull();
  });

  it("처음에는 이름 가나다순이고, 정렬 버튼을 누를 때마다 오름차순·내림차순이 번갈아 바뀐다", async () => {
    renderPage();
    await screen.findByText("홍길동");
    // 카드 순서 (카드마다 ⋯ 메뉴 버튼 이름에 연락처 이름이 들어 있음)
    const names = () => screen.getAllByLabelText(/ 메뉴$/).map((button) => button.getAttribute("aria-label")!.replace(" 메뉴", ""));
    expect(names()).toEqual(["김철수", "홍길동"]);
    expect(screen.queryByText("드래그하여 순서를 변경할 수 있습니다.")).toBeNull();
    fireEvent.click(screen.getByLabelText("이름 정렬"));
    expect(names()).toEqual(["홍길동", "김철수"]);
    fireEvent.click(screen.getByLabelText("이름 정렬"));
    expect(names()).toEqual(["김철수", "홍길동"]);
    // 업체 정렬: 가나출판 → 다라인쇄, 다시 누르면 반대
    fireEvent.click(screen.getByLabelText("업체 정렬"));
    expect(names()).toEqual(["홍길동", "김철수"]);
    fireEvent.click(screen.getByLabelText("업체 정렬"));
    expect(names()).toEqual(["김철수", "홍길동"]);
    // 관련 프로젝트 정렬: 값이 없는 연락처는 방향과 관계없이 맨 뒤
    fireEvent.click(screen.getByLabelText("관련 프로젝트 정렬"));
    expect(names()).toEqual(["홍길동", "김철수"]);
    fireEvent.click(screen.getByLabelText("관련 프로젝트 정렬"));
    expect(names()).toEqual(["홍길동", "김철수"]);
  });

  it("삭제는 확인 창을 거친다", async () => {
    vi.mocked(deleteContact).mockResolvedValue();
    renderPage();
    await screen.findByText("홍길동");
    fireEvent.click(screen.getByLabelText("김철수 메뉴"));
    fireEvent.click(await screen.findByText("연락처 삭제"));
    expect(deleteContact).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "삭제" }));
    await waitFor(() => expect(deleteContact).toHaveBeenCalledWith(2));
  });

  // 좁은 화면(sm 미만)으로 보이게 matchMedia를 바꿈
  function useMobileWidth() {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    return () => { window.matchMedia = original; };
  }

  it("좁은 화면도 카드·한 줄을 바꿀 수 있고, 한 줄 보기는 넓은 표 대신 이름·업체, 전화·메일, 프로젝트·메모 촘촘한 목록이다", async () => {
    localStorage.setItem("contacts-view", "card");
    const restore = useMobileWidth();
    try {
      renderPage();
      await screen.findByText("홍길동");
      expect(screen.getByText("최종 수정일 : 2026-11-17")).toBeTruthy();
      fireEvent.click(screen.getByText("한 줄"));
      // 넓은 표는 없고 짧은 목록만
      await waitFor(() => expect(screen.getByRole("list", { name: "외부 연락처 목록" })).toBeTruthy());
      expect(screen.queryByRole("table", { name: "외부 연락처 목록" })).toBeNull();
      expect(screen.getByText("등록팀 : 개발팀")).toBeTruthy();
      expect(screen.getByText("등록팀 : -")).toBeTruthy();
      expect(screen.getByText("010-1234-5678").closest("a")!.getAttribute("href")).toBe("tel:010-1234-5678");
      expect(screen.getByText("02-555-1234").closest("a")!.getAttribute("href")).toBe("tel:02-555-1234");
      fireEvent.click(screen.getByRole("button", { name: `${hong.email} 복사` }));
      expect(copyText).toHaveBeenCalledWith(hong.email);
      await waitFor(() => expect(showToast).toHaveBeenCalledWith("이메일 주소를 복사했습니다"));
      expect(screen.getByText("· 가나출판", { exact: false })).toBeTruthy();
      // 관련 프로젝트와 메모는 각각 한 줄
      expect(screen.getByText("교과서 개발, 전자책")).toBeTruthy();
      expect(screen.getByText("오전에만 통화 가능")).toBeTruthy();
      expect(localStorage.getItem("contacts-view")).toBe("list");
    } finally {
      restore();
      localStorage.removeItem("contacts-view");
    }
  });
});
