import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { ItemContent } from "./ItemContent";

describe("ItemContent", () => {
  afterEach(cleanup);

  it("페이지와 연결된 항목은 그 페이지로 가는 링크, 아닌 항목은 글자만 보여준다", () => {
    render(
      <MemoryRouter>
        <ItemContent item={{ content: "배포 체크리스트", documentId: 9 }} />
        <ItemContent item={{ content: "외부 회의", documentId: null }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "배포 체크리스트" }).getAttribute("href")).toBe("/documents/9");
    expect(screen.getByText("외부 회의").closest("a")).toBeNull();
  });
});
