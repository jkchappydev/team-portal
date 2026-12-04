import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { resetQueriesOnTeamChange, writeActiveTeam } from "./teamScope";

describe("teamScope", () => {
  it("팀을 바꾸면 로그인 정보만 남기고 받아 둔 조회 결과를 비운다", () => {
    const client = new QueryClient();
    client.setQueryData(["spaces"], [{ id: 1, name: "개발팀 프로젝트" }]);
    client.setQueryData(["documents", "recent"], [{ id: 2 }]);
    client.setQueryData(["auth", "me"], { memberId: 1 });
    const stop = resetQueriesOnTeamChange(client);

    writeActiveTeam("운영팀");

    expect(client.getQueryData(["spaces"])).toBeUndefined();
    expect(client.getQueryData(["documents", "recent"])).toBeUndefined();
    expect(client.getQueryData(["auth", "me"])).toEqual({ memberId: 1 });
    stop();
    writeActiveTeam(null);
  });
});
