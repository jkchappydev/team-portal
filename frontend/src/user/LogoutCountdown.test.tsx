import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { extendSession } from "../api/auth";
import { showToast } from "../toast/toastStore";
import { LogoutCountdown } from "./LogoutCountdown";
import { saveSession } from "./sessionClock";

vi.mock("../api/auth", () => ({ extendSession: vi.fn(), getSession: vi.fn(), logout: vi.fn() }));
vi.mock("../toast/toastStore", () => ({ showToast: vi.fn() }));

const HOUR = 60 * 60_000;

describe("LogoutCountdown", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); });
  afterEach(cleanup);

  function renderCountdown(remainingMs: number, extendable = true) {
    saveSession({ remainingMs, extendable });
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><LogoutCountdown /></QueryClientProvider></MantineProvider>);
  }

  it("연장하기를 누르면 남은 시간이 다시 4시간이 된다", async () => {
    vi.mocked(extendSession).mockResolvedValue({ remainingMs: 4 * HOUR, extendable: true });
    renderCountdown(2 * HOUR);
    expect(screen.getByRole("timer").textContent).toMatch(/^0[12]:/);
    fireEvent.click(screen.getByRole("button", { name: "연장하기" }));
    await waitFor(() => expect(screen.getByRole("timer").textContent).toMatch(/^(04:00:00|03:59:5\d)$/), { timeout: 3_000 });
  });

  it("연장하지 못하면 알린다", async () => {
    vi.mocked(extendSession).mockRejectedValue(new Error("실패"));
    renderCountdown(2 * HOUR);
    fireEvent.click(screen.getByRole("button", { name: "연장하기" }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("로그인 유지 시간을 연장하지 못했습니다. 다시 시도해 주세요."));
  });

  it("더 연장할 수 없으면 버튼을 숨긴다", () => {
    renderCountdown(2 * HOUR, false);
    expect(screen.getByRole("timer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "연장하기" })).toBeNull();
  });
});
