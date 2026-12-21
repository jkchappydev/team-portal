import { useMediaQuery, useReducedMotion } from "@mantine/hooks";
import { useLocation } from "react-router-dom";

// 글래스 디자인을 쓰는 화면과 화면 유형별로 켜는 모션 (새 메뉴는 여기에 주소만 더함, 다크·라이트 모드 공통)
// - panels: 최상위 칸 첫 등장·레이아웃 전환 (motion/panelMotion.ts)
// - haloMotion: 배경 원호 움직임 (끄면 제자리 조명만)
// 화면 공통 배경 효과 설정
// - halo: 배경 원호 조명(GlassHalo)과 그 움직임. 문서·글 위주 화면에서 움직이는 빛이 읽기를 방해해 꺼 둠
//   끄면 원호 요소를 그리지 않아 이미지 요청·타이머·합성 층이 모두 없음. true로 바꾸면 화면별 haloMotion 설정대로 다시 동작
export const GLASS_BACKGROUND = {
  halo: false,
} as const;

export interface GlassRoute {
  pattern: RegExp;
  panels: boolean;
  haloMotion: boolean;
}

export const GLASS_ROUTES: readonly GlassRoute[] = [
  { pattern: /^\/main$/, panels: true, haloMotion: true },
  // 목록·표·대시보드·작성 화면
  {
    pattern: /^\/(work-status|favorites|my-work|team|contacts|laptops|forms|monitoring|weekly-report|weekly-report\/write|members|access-logs|trash|feedback)$/,
    panels: true,
    haloMotion: true,
  },
  // 페이지 편집기·파일·일정 화면: 재질과 화면 틀만 (블록이 많은 편집 화면이라 칸 모션·원호 움직임 없음)
  { pattern: /^\/(spaces|documents|files|wbs)\//, panels: false, haloMotion: false },
];

export function glassRouteOf(pathname: string): GlassRoute | undefined {
  return GLASS_ROUTES.find((route) => route.pattern.test(pathname));
}

export function isGlassRoute(pathname: string): boolean {
  return glassRouteOf(pathname) !== undefined;
}

// 디자인·모션을 켤 범위 (다크·라이트 모드 공통: 테마는 색·재질 토큰만 바꾸고 범위·모션 조건에는 쓰지 않음)
// 테마를 바꿔도 아래 값이 그대로라 재질 범위·모션 설치가 다시 일어나지 않음 (다시 그리기·요청·등장 재생 없음)
// - design: 글래스 화면 (html[data-glass] 재질 범위, 동작 줄이기에서도 유지)
// - transitions: 동작 줄이기 아님 (페이지 전환 위치 이동, 글래스 범위 출입 시 사이드바·상단 바 전환, 차트 그리기)
// - glass: design + 동작 줄이기 아님 (버튼 눌림·카드 기울기, 드롭다운 순차 등장)
// - panels: 칸 첫 등장·레이아웃 전환을 쓰는 화면
// - pointer: 마우스 환경 (터치에서는 hover 계열 효과를 끔)
// - halo: 배경 원호 조명 (GLASS_BACKGROUND.halo로 전체 on/off, 켜면 동작 줄이기에서도 보이고), haloMotion: 원호 움직임
export function useGlassMotion() {
  const reduced = useReducedMotion() ?? false;
  const pointer = useMediaQuery("(hover: hover) and (pointer: fine)") ?? false;
  const { pathname } = useLocation();
  const transitions = !reduced;
  const route = glassRouteOf(pathname);
  const design = route !== undefined;
  return {
    design,
    transitions,
    glass: transitions && route !== undefined,
    panels: !!route?.panels,
    halo: GLASS_BACKGROUND.halo && design,
    haloMotion: GLASS_BACKGROUND.halo && design && !reduced && !!route?.haloMotion,
    pointer,
    reduced,
  };
}
