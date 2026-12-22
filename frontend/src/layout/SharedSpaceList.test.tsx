import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { SharedSpaceList } from "./SharedSpaceList";
import type { SharedItemDto, SpaceDto } from "../api/spaces";

const space: SpaceDto = { id: 3, name: "가상 앱", description: null, documentCount: 4, homeDocumentId: 30, kind: "PROJECT", section: "INTERNAL", icon: null, cover: null };

function item(overrides: Partial<SharedItemDto>): SharedItemDto {
  return { documentId: 30, title: "가상 앱", icon: null, documentKind: "PAGE", home: true, team: "개발팀", space, ...overrides };
}

function renderList(items: SharedItemDto[]) {
  render(
    <MantineProvider>
      <MemoryRouter>
        <SharedSpaceList items={items} />
      </MemoryRouter>
    </MantineProvider>,
  );
}

describe("SharedSpaceList", () => {
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });
  afterEach(cleanup);

  it("프로젝트는 프로젝트 화면으로, 페이지는 페이지 화면으로 연결한다", () => {
    renderList([
      item({}),
      item({ documentId: 41, title: "화면 설계", home: false }),
      item({ documentId: 42, title: "견적서.pdf", home: false, documentKind: "FILE" }),
    ]);

    expect(screen.getByRole("link", { name: /가상 앱/ }).getAttribute("href")).toBe("/spaces/3");
    expect(screen.getByRole("link", { name: /화면 설계/ }).getAttribute("href")).toBe("/documents/41");
    expect(screen.getByRole("link", { name: /견적서/ }).getAttribute("href")).toBe("/files/42");
    // 원래 팀은 마우스를 올렸을 때 안내로만 (제목 칸을 좁히지 않음)
    expect(screen.queryByText("개발팀")).toBeNull();
  });

  it("공유된 항목이 없으면 비어 있다고 보인다", () => {
    renderList([]);
    expect(screen.getByTestId("shared-list-empty").textContent).toBe("비어 있음");
  });
});
