import { expect, it } from "vitest";
import { formatClock } from "./sessionClock";

it.each([[4 * 3_600, "04:00:00"], [3 * 3_600 + 59 * 60 + 5, "03:59:05"], [600, "00:10:00"], [0, "00:00:00"]])(
  "%i초를 %s로 표시한다", (seconds, text) => {
    expect(formatClock(seconds)).toBe(text);
  },
);
