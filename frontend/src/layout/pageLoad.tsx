import { createContext, useContext } from "react";

// 화면 진입 로딩 공통 약속 (AppLayout이 제공, 화면은 PageGate로만 씀)
// - hold(): 화면의 필수 데이터를 기다리는 중임을 알림 → AppLayout은 주소가 바뀌어도 등장 애니메이션을 미룸. 돌려준 함수로 해제
// - reveal(): 필수 데이터가 모두 와서 실제 내용이 처음 그려진 커밋 직후(그리기 전)에 부름 → 완성된 배치 기준으로 등장 재생
// - path: 지금 화면 주소 (같은 화면 부품이 다른 주소로 이어 쓰일 때 새 주소 기준으로 다시 기다리게)
export interface PageLoad {
  hold: () => () => void;
  reveal: () => void;
  path: string;
}

const noop = () => {};

// AppLayout 밖(로그인 화면·테스트)에서는 아무것도 하지 않음
export const PageLoadContext = createContext<PageLoad>({ hold: () => noop, reveal: noop, path: "" });

export function usePageLoad(): PageLoad {
  return useContext(PageLoadContext);
}
