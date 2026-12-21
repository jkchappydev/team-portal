import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemberInfoFields } from "./MemberInfoForm";
import type { MemberInfoValues } from "./memberInfo";

// 서버 설정의 팀 목록 (팀원이 아직 없는 신설팀 포함)
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "운영팀", "기획팀", "신설팀"]), listSubTeams: vi.fn(async () => ({ 개발팀: ["플랫폼팀", "이북팀"], 운영팀: [] })) }));

function Harness({ initial, originalTeam }: { initial: MemberInfoValues; originalTeam?: string | null }) {
  const [values, setValues] = useState(initial);
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
    <MantineProvider>
      <MemberInfoFields name="홍길동" originalTeam={originalTeam} values={values} onChange={setValues} />
      <output data-testid="values">{`${values.team}/${values.subTeam}`}</output>
    </MantineProvider>
    </QueryClientProvider>
  );
}

const empty: MemberInfoValues = { name: "", department: "", team: "", subTeam: "", jobRank: null, phone: "", extension: "" };
const options = () => Array.from(document.querySelectorAll("[data-combobox-option]")).map((o) => o.textContent);
const inputOf = (label: RegExp) => screen.queryAllByLabelText(label).find((el) => el.tagName === "INPUT") as HTMLInputElement | undefined;
const pick = (label: string) => fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === label)!);

describe("MemberInfoFields 부서·팀", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  // 사업부는 한 곳이라 고르는 칸이 없고, 부서는 서버 목록(신설 부서 포함)과 맨 위 사업부 직속
  it("사업부 칸 없이 부서를 고르고, 맨 위에 사업부 직속이 있다", async () => {
    render(<Harness initial={empty} />);
    await waitFor(() => expect(options()).toEqual(expect.arrayContaining(["운영팀", "기획팀", "신설팀"])));
    expect(options()[0]).toBe("사업부 직속 (부서 없음)");
    expect(screen.queryByText("문화콘텐츠사업부")).toBeNull();
    pick("기획팀");
    expect(screen.getByTestId("values").textContent).toBe("기획팀/");
  });

  it("팀이 있는 부서를 고르면 팀 칸이 나오고(비우면 부서 총괄), 팀이 없는 부서로 바꾸면 칸이 사라지고 값도 비운다", async () => {
    render(<Harness initial={empty} />);
    await waitFor(() => expect(options()).toContain("개발팀"));
    expect(inputOf(/^팀/)).toBeUndefined();

    pick("개발팀");
    await waitFor(() => expect(inputOf(/^팀/)?.placeholder).toBe("부서 총괄 (팀 없음)"));
    await waitFor(() => expect(options()).toContain("이북팀"));
    pick("이북팀");
    expect(screen.getByTestId("values").textContent).toBe("개발팀/이북팀");

    pick("운영팀");
    expect(screen.getByTestId("values").textContent).toBe("운영팀/");
    expect(inputOf(/^팀/)).toBeUndefined();
  });

  it("목록에 없는 예전 부서도 함께 보여 준다", async () => {
    render(<Harness initial={{ ...empty, team: "예전팀" }} originalTeam="예전팀" />);
    await waitFor(() => expect(options()).toContain("예전팀"));
  });
});
