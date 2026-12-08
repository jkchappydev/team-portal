import { useQuery } from "@tanstack/react-query";
import { getLinkAccount, linkAccountKey } from "../api/links";
import type { LinkDto } from "../api/links";

// 링크 하나의 계정 정보를 팝업·수정 창을 열 때만 읽음 (계정 정보가 없는 링크는 요청하지 않음)
// 비밀번호가 화면 캐시에 오래 남지 않도록 창을 닫으면 바로 버림
export function useLinkAccount(link: LinkDto | null) {
  return useQuery({
    queryKey: linkAccountKey(link?.id ?? 0),
    queryFn: () => getLinkAccount(link!.id),
    enabled: !!link?.hasAccountInfo,
    gcTime: 0,
    staleTime: 0,
  });
}
