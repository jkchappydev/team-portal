import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { PageGate } from "./PageGate";
import type { RequiredQuery } from "./PageGate";
import { PageLoadContext } from "./pageLoad";

// react-query 조회 결과 모양의 가짜 조회
function query(overrides: Partial<RequiredQuery>): RequiredQuery {
  return { data: undefined, isPending: false, isError: false, isFetching: false, fetchStatus: "idle", refetch: vi.fn(), ...overrides };
}
const loading = () => query({ isPending: true, isFetching: true, fetchStatus: "fetching" });
const loaded = (data: unknown = []) => query({ data });

function setup(path = "/a") {
  const release = vi.fn();
  const load = { hold: vi.fn(() => release), reveal: vi.fn(), path };
  const view = (queries: RequiredQuery[], nextPath = path) => (
    <MantineProvider>
      <PageLoadContext.Provider value={{ ...load, path: nextPath }}>
        <PageGate queries={queries} errorMessage="정보를 불러오지 못했습니다."><div>실제 화면</div></PageGate>
      </PageLoadContext.Provider>
    </MantineProvider>
  );
  return { load, release, view };
}

describe("PageGate", () => {
  beforeAll(() => {
    // MantineProvider가 쓰는 matchMedia가 jsdom에 없어 흉내
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  it("캐시가 없으면 실제 화면 대신 로딩 표시만 보이고 등장을 붙잡았다가, 필수 조회가 모두 오면 한 번만 등장시킨다", () => {
    const { load, release, view } = setup();
    const { rerender } = render(view([loading(), loading()]));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("실제 화면")).toBeNull();
    expect(load.hold).toHaveBeenCalledTimes(1);
    // 하나만 와도 계속 기다림 (응답 시각이 달라도 반쪽 화면을 먼저 보이지 않음)
    rerender(view([loaded(), loading()]));
    expect(screen.queryByText("실제 화면")).toBeNull();
    rerender(view([loaded(), loaded()]));
    expect(screen.getByText("실제 화면")).toBeTruthy();
    expect(release).toHaveBeenCalledTimes(1);
    expect(load.reveal).toHaveBeenCalledTimes(1);
  });

  it("캐시가 있으면 로딩 표시·붙잡기 없이 바로 실제 화면 (등장은 주소 변경 쪽이 맡음)", () => {
    const { load, view } = setup();
    render(view([loaded()]));
    expect(screen.getByText("실제 화면")).toBeTruthy();
    expect(load.hold).not.toHaveBeenCalled();
    expect(load.reveal).not.toHaveBeenCalled();
  });

  it("빈 목록도 받은 것이라 바로 실제 화면 (빈 상태 안내는 화면이 보여 줌)", () => {
    const { view } = setup();
    render(view([loaded([])]));
    expect(screen.getByText("실제 화면")).toBeTruthy();
  });

  it("한 번 보여 준 뒤에는 다시 받는 중이어도 화면을 가리지 않는다", () => {
    const { load, view } = setup();
    const { rerender } = render(view([loaded()]));
    rerender(view([loading()]));
    expect(screen.getByText("실제 화면")).toBeTruthy();
    expect(load.hold).not.toHaveBeenCalled();
  });

  it("같은 화면 부품이 다른 주소로 이어 쓰이고 새 주소 데이터가 없으면 다시 로딩 표시", () => {
    const { load, view } = setup();
    const { rerender } = render(view([loaded()], "/documents/1"));
    rerender(view([loading()], "/documents/2"));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(load.hold).toHaveBeenCalledTimes(1);
  });

  it("필수 조회가 실패하면 무한 로딩 대신 안내와 다시 시도, 누르면 실패한 조회만 다시 받는다", () => {
    const { view } = setup();
    const failed = query({ isError: true });
    const ok = loaded();
    render(view([ok, failed]));
    expect(screen.getByText("정보를 불러오지 못했습니다.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(failed.refetch).toHaveBeenCalledTimes(1);
    expect(ok.refetch).not.toHaveBeenCalled();
  });

  it("꺼 둔 조회(enabled: false)는 기다리지 않는다", () => {
    const { view } = setup();
    render(view([loaded(), query({ isPending: true, fetchStatus: "idle" })]));
    expect(screen.getByText("실제 화면")).toBeTruthy();
  });

  it("기다리는 중에 화면을 떠나면 붙잡은 것을 푼다", () => {
    const { release, view } = setup();
    const { unmount } = render(view([loading()]));
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });
});

