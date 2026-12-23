import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportActivity } from "../api/auth";
import { ACTIVITY_KEY, IDLE_CHECK_MS, IDLE_LIMIT_MS, REPORT_INTERVAL_MS, watchActivity } from "./idleLogout";

vi.mock("../api/auth", () => ({ reportActivity: vi.fn() }));

const HOUR = 60 * 60_000;

function movePointer(x: number, y: number) {
  window.dispatchEvent(new MouseEvent("pointermove", { screenX: x, screenY: y }));
}

describe("watchActivity", () => {
  const onIdle = vi.fn();
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    vi.mocked(reportActivity).mockResolvedValue(undefined);
    localStorage.clear();
    stop = watchActivity(onIdle);
  });
  afterEach(() => { stop(); vi.useRealTimers(); });

  it("조작이 없으면 제한 시간 뒤 한 번만 알린다", () => {
    vi.advanceTimersByTime(IDLE_LIMIT_MS - IDLE_CHECK_MS);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(IDLE_CHECK_MS * 3);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("조작하면 그때부터 다시 센다", () => {
    vi.advanceTimersByTime(3 * HOUR);
    window.dispatchEvent(new KeyboardEvent("keydown"));
    vi.advanceTimersByTime(3 * HOUR);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(HOUR + IDLE_CHECK_MS);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("멈춘 마우스에서 생긴 이동 이벤트는 조작으로 보지 않는다", () => {
    movePointer(10, 10);
    vi.advanceTimersByTime(3 * HOUR);
    movePointer(10, 10);
    vi.advanceTimersByTime(HOUR + IDLE_CHECK_MS);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("다른 탭에서 조작 중이면 유지한다", () => {
    vi.advanceTimersByTime(3 * HOUR);
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    vi.advanceTimersByTime(2 * HOUR);
    expect(onIdle).not.toHaveBeenCalled();
  });

  it("절전에서 깨어난 뒤 첫 조작으로 연장되지 않는다", () => {
    vi.setSystemTime(Date.now() + 5 * HOUR);
    window.dispatchEvent(new KeyboardEvent("keydown"));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("서버에는 간격마다 한 번만 알리고 마지막 조작도 빠뜨리지 않는다", () => {
    expect(reportActivity).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    for (let i = 0; i < 10; i++) window.dispatchEvent(new KeyboardEvent("keydown"));
    expect(reportActivity).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REPORT_INTERVAL_MS);
    expect(reportActivity).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(HOUR);
    expect(reportActivity).toHaveBeenCalledTimes(2);
  });
});
