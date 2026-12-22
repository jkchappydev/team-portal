import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFeedback, deleteFeedback, listFeedback, markFeedbackDone, updateFeedback } from "../api/feedback";
import type { FeedbackDto } from "../api/feedback";
import { useCurrentUser } from "../user/currentUser";
import { FeedbackPage } from "./FeedbackPage";

vi.mock("../api/feedback", async (original) => ({
  ...(await original<typeof import("../api/feedback")>()),
  listFeedback: vi.fn(), createFeedback: vi.fn(), updateFeedback: vi.fn(), deleteFeedback: vi.fn(), markFeedbackDone: vi.fn(),
}));
vi.mock("../user/currentUser", () => ({ useCurrentUser: vi.fn() }));

const AT = "2026-12-21T01:00:00Z";
const item = (id: number, patch: Partial<FeedbackDto> = {}): FeedbackDto => ({
  id, title: `글${id}`, content: `내용${id}`, createdBy: 1, createdByName: "나", createdAt: AT, updatedAt: AT,
  doneAt: null, doneByName: null, images: [], ...patch,
});
const page = (items: FeedbackDto[]) => ({ items, total: items.length });

describe("FeedbackPage", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    URL.createObjectURL ??= () => "blob:preview";
    URL.revokeObjectURL ??= () => {};
  });
  beforeEach(() => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 1, name: "나", active: true }, me: null });
    vi.mocked(listFeedback).mockResolvedValue(page([item(1), item(2, { createdBy: 2, createdByName: "남", doneAt: AT, doneByName: "관리자" })]));
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  const renderPage = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MantineProvider><QueryClientProvider client={client}><FeedbackPage /></QueryClientProvider></MantineProvider>);
  };

  it("목록에 작성자와 완료된 글의 체크를 보여 준다", async () => {
    renderPage();

    const mine = (await screen.findByText("글1")).closest("tr")!;
    const done = screen.getByText("글2").closest("tr")!;
    expect(within(done).getByText("남")).toBeTruthy();
    // 관리자가 아니면 체크 칸 대신 완료된 글에만 체크 표시
    expect(within(done).getByRole("img", { name: "완료" })).toBeTruthy();
    expect(within(mine).queryByRole("img", { name: "완료" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(listFeedback).toHaveBeenLastCalledWith(0);
  });

  it("글이 없으면 안내 문구 줄에 마우스 올림 표시를 넣지 않는다", async () => {
    vi.mocked(listFeedback).mockResolvedValue(page([]));
    renderPage();
    const empty = (await screen.findByText("등록된 버그 및 건의가 없습니다.")).closest("tr")!;
    expect(empty.hasAttribute("data-hover")).toBe(false);
    cleanup();

    vi.mocked(listFeedback).mockResolvedValue(page([item(1)]));
    renderPage();
    expect((await screen.findByText("글1")).closest("tr")!.hasAttribute("data-hover")).toBe(true);
  });

  it("작성 창에서 제목·내용을 입력해 등록한다", async () => {
    vi.mocked(createFeedback).mockResolvedValue(item(3));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "작성하기" }));
    const dialog = await screen.findByRole("dialog", { name: "버그 및 건의 작성하기" });
    fireEvent.change(within(dialog).getByLabelText(/^제목/), { target: { value: " 엑셀 내보내기 " } });
    fireEvent.change(within(dialog).getByLabelText(/^내용/), { target: { value: "근무 상황표" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "등록" }));

    await waitFor(() => expect(createFeedback).toHaveBeenCalledWith({ title: "엑셀 내보내기", content: "근무 상황표", images: [] }));
  });

  it("이미지를 여러 장 첨부하고, 이미지가 아닌 파일은 막는다", async () => {
    vi.mocked(createFeedback).mockResolvedValue(item(3));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "작성하기" }));
    const dialog = await screen.findByRole("dialog", { name: "버그 및 건의 작성하기" });
    const a = new File(["a"], "a.png", { type: "image/png" });
    const b = new File(["b"], "b.jpg", { type: "image/jpeg" });
    fireEvent.change(within(dialog).getByLabelText("이미지 파일"), { target: { files: [a] } });
    fireEvent.change(within(dialog).getByLabelText("이미지 파일"), { target: { files: [b] } });
    fireEvent.change(within(dialog).getByLabelText("이미지 파일"),
      { target: { files: [new File(["x"], "x.pdf", { type: "application/pdf" })] } });
    expect(within(dialog).getByText("PNG, JPG, GIF, WEBP 이미지만 첨부할 수 있습니다.")).toBeTruthy();
    expect(within(dialog).getByText(/^2\/10장/)).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText(/^제목/), { target: { value: "화면 깨짐" } });
    fireEvent.change(within(dialog).getByLabelText(/^내용/), { target: { value: "캡처 첨부" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "등록" }));
    await waitFor(() => expect(createFeedback).toHaveBeenCalledWith({ title: "화면 깨짐", content: "캡처 첨부", images: [a, b] }));
  });

  it("본인 글만 상세 창에서 수정·삭제할 수 있다", async () => {
    vi.mocked(listFeedback).mockResolvedValue(page([
      item(1, { images: [{ id: 7, name: "a.png" }, { id: 8, name: "b.png" }] }),
      item(2, { createdBy: 2, createdByName: "남", doneAt: AT, doneByName: "관리자" }),
    ]));
    vi.mocked(updateFeedback).mockResolvedValue(item(1, { title: "바꾼 제목" }));
    vi.mocked(deleteFeedback).mockResolvedValue(undefined);
    renderPage();

    // 남의 글: 수정·삭제 버튼 없음
    fireEvent.click(await screen.findByText("글2"));
    expect(await screen.findByText("내용2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
    fireEvent.click(screen.getByText("글1"));
    expect(await screen.findByText("내용1")).toBeTruthy();

    expect(screen.getByRole("button", { name: "a.png 크게 보기" })).toBeTruthy();

    // 수정: 기존 이미지 하나를 빼면 남은 이미지만 보냄
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    const dialog = await screen.findByRole("dialog", { name: "버그 및 건의 수정" });
    fireEvent.change(within(dialog).getByLabelText(/^제목/), { target: { value: "바꾼 제목" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "a.png 첨부 해제" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(updateFeedback).toHaveBeenCalledWith(1,
      { title: "바꾼 제목", content: "내용1", images: [], keepImageIds: [8] }));

    fireEvent.click(await screen.findByRole("button", { name: "삭제" }));
    const confirm = await screen.findByRole("dialog", { name: "해당 글을 삭제하시겠습니까?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(deleteFeedback).toHaveBeenCalledWith(1));
  });

  it("관리자는 목록에서 완료를 체크하고, 남의 글은 수정할 수 없다", async () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: 9, name: "관리자", active: true, admin: true }, me: null });
    vi.mocked(markFeedbackDone).mockResolvedValue(item(1, { doneAt: AT, doneByName: "관리자" }));
    renderPage();

    // 체크 칸을 눌러도 상세 창은 열리지 않음
    fireEvent.click(await screen.findByRole("checkbox", { name: "글1 완료" }));
    await waitFor(() => expect(markFeedbackDone).toHaveBeenCalledWith(1, true));
    expect(screen.queryByText("내용1")).toBeNull();

    fireEvent.click(screen.getByText("글1"));
    expect(await screen.findByText("내용1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  });
});
