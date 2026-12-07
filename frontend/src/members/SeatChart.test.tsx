import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getSeatChart } from "../api/seatChart";
import { SeatChart } from "./SeatChart";

vi.mock("../api/seatChart", async (original) => ({
  ...(await original<typeof import("../api/seatChart")>()),
  getSeatChart: vi.fn(),
  uploadSeatChart: vi.fn(),
  deleteSeatChart: vi.fn(),
}));

function renderChart(admin: boolean) {
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SeatChart admin={admin} />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("SeatChart", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => cleanup());

  it("배치도가 있으면 버전이 붙은 주소로 이미지를 보여 주고, 관리자에게만 바꾸기·삭제가 보인다", async () => {
    vi.mocked(getSeatChart).mockResolvedValue({ exists: true, version: 42, updatedAt: "2026-12-07T01:00:00Z", updatedByName: "관리자" });
    renderChart(true);
    const img = await screen.findByRole("img", { name: "자리 배치도" });
    expect(img.getAttribute("src")).toBe("/api/seat-chart/image?v=42");
    expect(screen.getByRole("button", { name: "이미지 바꾸기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "삭제" })).toBeTruthy();
    cleanup();

    renderChart(false);
    expect(await screen.findByRole("img", { name: "자리 배치도" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "이미지 바꾸기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
  });

  it("배치도가 없으면 안내 문구와 관리자에게 올리기 버튼을 보여 준다", async () => {
    vi.mocked(getSeatChart).mockResolvedValue({ exists: false, version: null, updatedAt: null, updatedByName: null });
    renderChart(true);
    expect(await screen.findByText("자리 배치도를 등록해주세요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "이미지 올리기" })).toBeTruthy();
  });
});
