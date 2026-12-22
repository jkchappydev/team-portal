import { useQuery } from "@tanstack/react-query";
import { listSharedSpaces } from "../api/spaces";
import { useActiveTeam } from "../useActiveTeam";

// 공유된 프로젝트 목록 (보는 팀을 바꾸면 다시 조회, 공간 목록을 갱신할 때 함께 갱신되도록 "spaces" 아래 키)
export function useSharedSpaces(enabled = true) {
  const activeTeam = useActiveTeam();
  return useQuery({ queryKey: ["spaces", "shared", activeTeam], queryFn: listSharedSpaces, enabled });
}
