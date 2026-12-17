import { describe, expect, it } from "vitest";
import { slideDurationMs } from "./useSlidingIndicator";

describe("slideDurationMs", () => {
  it("가까운 메뉴는 짧게, 멀수록 길게 이동하되 상·하한을 넘지 않는다", () => {
    const near = slideDurationMs(36);
    const mid = slideDurationMs(200);
    const far = slideDurationMs(900);
    expect(near).toBeGreaterThanOrEqual(220);
    expect(near).toBeLessThan(mid);
    expect(mid).toBeLessThan(far);
    expect(far).toBeLessThanOrEqual(420);
    expect(slideDurationMs(5000)).toBe(420);
    expect(slideDurationMs(0)).toBe(220);
  });
});
