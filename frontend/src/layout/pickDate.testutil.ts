import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";
import { dayLabel } from "./dateLabel";

// 테스트용: 공통 날짜 칸(DateField)을 열고 그 날짜를 누름 (다른 달이면 다음·이전 달로 넘김)
export async function pickDate(field: HTMLElement, date: string) {
  fireEvent.click(field);
  const label = dayLabel(date);
  // 화면의 다른 표와 헷갈리지 않게 달력 머리(연·월)가 뜰 때까지 기다림
  await waitFor(() => expect(document.querySelector("[class*=calendarHeaderLevel]")).not.toBeNull());
  for (let step = 0; step < 120; step += 1) {
    const day = screen.queryAllByLabelText(label).find((element) => element.tagName === "BUTTON" && !element.hasAttribute("data-outside"));
    if (day) {
      fireEvent.click(day);
      return;
    }
    const shown = document.querySelector("[class*=calendarHeaderLevel]")?.textContent ?? "";
    const [year, month] = (shown.match(/\d+/g) ?? []).map(Number);
    const [wantYear, wantMonth] = date.split("-").map(Number);
    const direction = wantYear * 12 + wantMonth > year * 12 + month ? "next" : "previous";
    fireEvent.click(document.querySelector(`button[data-direction="${direction}"]`)!);
  }
  throw new Error(`달력에서 ${date}를 찾지 못했습니다.`);
}
