import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markDocumentRead } from "../api/notifications";
import { useMarkDocumentRead } from "./useMarkDocumentRead";

vi.mock("../api/notifications", () => ({ markDocumentRead: vi.fn(() => Promise.resolve()) }));

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe("useMarkDocumentRead", () => {
  beforeEach(() => vi.mocked(markDocumentRead).mockClear());
  afterEach(cleanup);

  it("열 때 확인 처리하고, 떠날 때는 페이지가 내려가도 끝까지 보내도록 확인 처리한다", () => {
    const { unmount } = renderHook(() => useMarkDocumentRead(5), { wrapper });
    expect(markDocumentRead).toHaveBeenLastCalledWith(5, false);

    unmount();
    expect(markDocumentRead).toHaveBeenLastCalledWith(5, true);
  });

  it("탭을 닫거나 새로고침으로 떠날 때(pagehide)도 확인 처리한다", () => {
    const { unmount } = renderHook(() => useMarkDocumentRead(5), { wrapper });
    vi.mocked(markDocumentRead).mockClear();

    window.dispatchEvent(new Event("pagehide"));
    expect(markDocumentRead).toHaveBeenCalledWith(5, true);

    // 떠난 뒤에는 더 이상 듣지 않음
    unmount();
    vi.mocked(markDocumentRead).mockClear();
    window.dispatchEvent(new Event("pagehide"));
    expect(markDocumentRead).not.toHaveBeenCalled();
  });

  it("문서가 없으면 아무것도 하지 않는다", () => {
    renderHook(() => useMarkDocumentRead(null), { wrapper });
    expect(markDocumentRead).not.toHaveBeenCalled();
  });
});
