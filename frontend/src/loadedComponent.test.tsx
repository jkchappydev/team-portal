import { act, cleanup, render, screen } from "@testing-library/react";
import { Component } from "react";
import type { ComponentType, ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadedComponent } from "./loadedComponent";

function Hello({ name }: { name: string }) {
  return <p>{name}님</p>;
}

class Boundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    return this.state.message ?? this.props.children;
  }
}

describe("loadedComponent", () => {
  afterEach(cleanup);

  it("받는 동안 대기 표시를 보여 주고, 받으면 기다리지 않고 바로 그린다", async () => {
    let resolve: (component: ComponentType<{ name: string }>) => void = () => {};
    const Loaded = loadedComponent(() => new Promise<ComponentType<{ name: string }>>((done) => { resolve = done; }), <span>대기</span>);
    render(<Loaded name="홍길동" />);
    expect(screen.getByText("대기")).toBeTruthy();

    // 시간을 보내지 않고 받은 직후 확인 (React.lazy는 여기서 아직 대기 표시)
    await act(async () => resolve(Hello));
    expect(screen.getByText("홍길동님")).toBeTruthy();
    expect(screen.queryByText("대기")).toBeNull();
  });

  it("미리 받아 두면 대기 표시 없이 그리고, 여러 번 불러도 한 번만 받는다", async () => {
    const load = vi.fn(() => Promise.resolve(Hello));
    const Loaded = loadedComponent(load, <span>대기</span>);
    Loaded.preload();
    Loaded.preload();
    await Promise.resolve();
    render(<Loaded name="홍길동" />);
    expect(screen.getByText("홍길동님")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("받지 못하면 상위 오류 화면으로 넘긴다", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Loaded = loadedComponent<{ name: string }>(() => Promise.reject(new Error("ChunkLoadError")));
    render(<Boundary><Loaded name="홍길동" /></Boundary>);
    expect(await screen.findByText("ChunkLoadError")).toBeTruthy();
    quiet.mockRestore();
  });

  it("서버에서 미리 그릴 때는 받아 둔 조각이 있어도 대기 표시를 그린다", async () => {
    const Loaded = loadedComponent(() => Promise.resolve(Hello), <span>대기</span>);
    Loaded.preload();
    await Promise.resolve();
    expect(renderToString(<Loaded name="홍길동" />)).toBe("<span>대기</span>");
  });
});
