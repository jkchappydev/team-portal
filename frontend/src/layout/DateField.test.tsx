import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DateField } from "./DateField";
import { pickDate } from "./pickDate.testutil";

describe("공통 날짜 칸", () => {
  beforeAll(() => {
    // Mantine 펼침 위치 계산·색 모드가 쓰는 API가 jsdom에 없어 흉내
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(cleanup);

  it("값을 YYYY-MM-DD로 보이고, 달력은 한국어·일요일 시작이며 날짜를 누르면 그 날짜 문자열을 넘긴다", async () => {
    const onChange = vi.fn();
    render(<MantineProvider><DateField label="시작일" value="2026-12-15" onChange={onChange} /></MantineProvider>);
    const field = screen.getByLabelText("시작일");
    expect(field.textContent).toBe("2026-12-15");
    await pickDate(field, "2026-12-24");
    expect(document.querySelector("[class*=calendarHeaderLevel]")?.textContent).toBe("2026년 12월");
    expect(Array.from(document.querySelectorAll("thead th")).map((th) => th.textContent).join("")).toBe("일월화수목금토");
    expect(onChange).toHaveBeenCalledWith("2026-12-24");
  });

  it("고를 수 있는 첫날 이전 날짜는 누를 수 없다", async () => {
    const onChange = vi.fn();
    render(<MantineProvider><DateField label="종료일" value="2026-12-15" minDate="2026-12-10" onChange={onChange} /></MantineProvider>);
    await pickDate(screen.getByLabelText("종료일"), "2026-12-09");
    expect(onChange).not.toHaveBeenCalled();
  });
});
