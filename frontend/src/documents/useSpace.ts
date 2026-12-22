import { useQuery } from "@tanstack/react-query";
import { getSpace, listSpaces } from "../api/spaces";

// 프로젝트 하나: 이 팀 목록(사이드바와 같은 캐시)에 있으면 그대로, 없으면(다른 팀 프로젝트) 따로 조회
export function useSpace(spaceId: number | null, enabled = true) {
  const listQuery = useQuery({ queryKey: ["spaces"], queryFn: listSpaces, enabled });
  const listed = spaceId === null ? undefined : listQuery.data?.find((s) => s.id === spaceId);
  const otherTeam = enabled && spaceId !== null && listQuery.isSuccess && !listed;
  const oneQuery = useQuery({
    queryKey: ["spaces", "one", spaceId],
    queryFn: () => getSpace(spaceId as number),
    enabled: otherTeam,
    retry: false,
  });
  // 화면 진입을 기다릴 조회 (다른 팀 프로젝트면 따로 조회한 것까지)
  const queries = otherTeam ? [listQuery, oneQuery] : [listQuery];
  return { space: listed ?? (otherTeam ? oneQuery.data : undefined), queries, listQuery };
}
