import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DEPARTMENTS, MemberInfoFields, ORGANIZATION } from "./MemberInfoForm";
import type { MemberInfoValues } from "./memberInfo";

function Harness({ initial, originalDepartment, originalTeam }: {
  initial: MemberInfoValues; originalDepartment?: string | null; originalTeam?: string | null;
}) {
  const [values, setValues] = useState(initial);
  return (
    <MantineProvider>
      <MemberInfoFields name="홍길동" originalDepartment={originalDepartment} originalTeam={originalTeam} values={values} onChange={setValues} />
      <output data-testid="values">{`${values.department}/${values.team}`}</output>
    </MantineProvider>
  );
}

const empty: MemberInfoValues = { department: "", team: "", jobRank: null, phone: "", extension: "" };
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

  it("부서 아래 개발팀·운영팀·기획팀을 둔다", () => {
    expect(DEPARTMENTS).toHaveLength(1);
    expect(ORGANIZATION[DEPARTMENTS[0]]).toEqual(["개발팀", "운영팀", "기획팀"]);
  });

  it("부서를 고르기 전에는 팀을 고를 수 없고, 부서를 고르면 그 부서의 하위 팀이 나온다", () => {
    render(<Harness initial={empty} />);
    const team = teamInput();
    expect(team.disabled).toBe(true);
    expect(team.placeholder).toBe("부서를 먼저 고르세요");

    pick(DEPARTMENTS[0]);
    expect(team.disabled).toBe(false);
    expect(options()).toEqual(expect.arrayContaining(["운영팀", "기획팀"]));
    pick("기획팀");
    expect(screen.getByTestId("values").textContent).toBe(`${DEPARTMENTS[0]}/기획팀`);
  });

  it("예전 부서로 바꾸면 그 부서에 없는 팀은 비운다", () => {
    render(<Harness initial={{ ...empty, department: DEPARTMENTS[0], team: "운영팀" }} originalDepartment="예전 부서" originalTeam={null} />);
    pick("예전 부서");
    expect(screen.getByTestId("values").textContent).toBe("예전 부서/");
    expect(teamInput().disabled).toBe(true);
  });
});
