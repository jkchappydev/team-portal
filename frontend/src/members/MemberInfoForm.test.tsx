import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DEPARTMENTS, MemberInfoFields } from "./MemberInfoForm";
import type { MemberInfoValues } from "./memberInfo";

// 서버 설정의 팀 목록 (팀원이 아직 없는 신설팀 포함)
vi.mock("../api/teams", () => ({ getDepartment: vi.fn(async () => "문화콘텐츠사업부"), listTeams: vi.fn(async () => ["개발팀", "운영팀", "기획팀", "신설팀"]), listSubTeams: vi.fn(async () => ({ 개발팀: ["플랫폼팀", "이북팀"], 운영팀: [] })) }));

function Harness({ initial, originalDepartment, originalTeam }: {
  initial: MemberInfoValues; originalDepartment?: string | null; originalTeam?: string | null;
}) {
  const [values, setValues] = useState(initial);
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
    <MantineProvider>
      <MemberInfoFields name="홍길동" originalDepartment={originalDepartment} originalTeam={originalTeam} values={values} onChange={setValues} />
      <output data-testid="values">{`${values.department}/${values.team}/${values.subTeam}`}</output>
    </MantineProvider>
    </QueryClientProvider>
  );
}

const empty: MemberInfoValues = { department: "", team: "", subTeam: "", jobRank: null, phone: "", extension: "" };
const options = () => Array.from(document.querySelectorAll("[data-combobox-option]")).map((o) => o.textContent);
// 팀 선택 칸의 입력 상자 (같은 라벨을 쓰는 목록 상자는 빼고)
const teamInput = () => screen.getAllByLabelText(/^팀/).find((el) => el.tagName === "INPUT") as HTMLInputElement;
const pick = (label: string) => fireEvent.click(Array.from(document.querySelectorAll("[data-combobox-option]")).find((o) => o.textContent === label)!);

describe("MemberInfoFields 부서·팀", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  it("부서는 한 곳이고, 팀은 서버 팀 목록 그대로 고를 수 있다 (팀원이 없는 신설팀 포함)", async () => {
    expect(DEPARTMENTS).toHaveLength(1);
    render(<Harness initial={{ ...empty, department: DEPARTMENTS[0] }} />);
    await waitFor(() => expect(teamInput().disabled).toBe(false));
    expect(options()).toEqual(expect.arrayContaining(["운영팀", "기획팀", "신설팀"]));
  });

  it("부서를 고르기 전에는 팀을 고를 수 없고, 부서를 고르면 그 부서의 하위 팀이 나온다", async () => {
    render(<Harness initial={empty} />);
    const team = teamInput();
    expect(team.disabled).toBe(true);
    expect(team.placeholder).toBe("부서를 먼저 고르세요");

    pick(DEPARTMENTS[0]);
    await waitFor(() => expect(team.disabled).toBe(false));
    expect(options()).toEqual(expect.arrayContaining(["운영팀", "기획팀"]));
    pick("기획팀");
    expect(screen.getByTestId("values").textContent).toBe(`${DEPARTMENTS[0]}/기획팀/`);
  });

  it("예전 부서로 바꾸면 그 부서에 없는 팀은 비운다", () => {
    render(<Harness initial={{ ...empty, department: DEPARTMENTS[0], team: "운영팀" }} originalDepartment="예전 부서" originalTeam={null} />);
    pick("예전 부서");
    expect(screen.getByTestId("values").textContent).toBe("예전 부서//");
    expect(teamInput().disabled).toBe(true);
  });

  it("하위 팀이 있는 팀을 고르면 소속 칸이 나오고, 하위 팀이 없는 팀으로 바꾸면 칸이 사라지고 값도 비운다", async () => {
    render(<Harness initial={{ ...empty, department: DEPARTMENTS[0] }} />);
    await waitFor(() => expect(teamInput().disabled).toBe(false));
    expect(screen.queryByLabelText("소속")).toBeNull();

    pick("개발팀");
    await waitFor(() => expect(screen.getAllByLabelText("소속").length).toBeGreaterThan(0));
    pick("이북팀");
    expect(screen.getByTestId("values").textContent).toBe(`${DEPARTMENTS[0]}/개발팀/이북팀`);

    pick("운영팀");
    expect(screen.getByTestId("values").textContent).toBe(`${DEPARTMENTS[0]}/운영팀/`);
    expect(screen.queryByLabelText("소속")).toBeNull();
  });
});
