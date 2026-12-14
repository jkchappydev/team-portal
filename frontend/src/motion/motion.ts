import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { useGSAP } from "@gsap/react";

// GSAP 플러그인 등록 (앱 전체에서 한 번)
gsap.registerPlugin(useGSAP, MotionPathPlugin, Flip);

// 공통 모션 값: index.css의 --motion-* 변수와 같은 값 (GSAP은 초 단위)
export const MOTION = {
  fast: 0.12,
  normal: 0.2,
  slow: 0.3,
  shine: 0.6,
  ambient: 45,
  // cubic-bezier(0.22, 1, 0.36, 1)에 가까운 감속 곡선
  ease: "power3.out",
  easeInOut: "sine.inOut",
} as const;

// 화면 전환 공통 값 (index.css --motion-nav·--motion-enter-title·--motion-enter·--motion-enter-stagger·--motion-crossfade와 같은 값, ms)
// 사이드바 선택 표시·화면 제목·본문 등장은 같은 커밋에서 함께 출발하고 서로 기다리지 않음
export const NAV_MOTION = {
  indicatorMs: 400,
  titleMs: 400,
  enterMs: 500,
  staggerMs: 40,
  crossfadeMs: 220,
  // 화면 진입 로딩 표시가 보이기 시작하기까지 (이보다 빨리 받으면 로딩 표시 없이 바로 내용, index.css --motion-loader-delay)
  loaderDelayMs: 200,
} as const;

// CSS·Web Animations용 같은 감속 곡선 (index.css --motion-ease)
export const MOTION_EASE_CSS = "cubic-bezier(0.22, 1, 0.36, 1)";

export { gsap, Flip, useGSAP };

// 운영체제의 동작 줄이기 설정
export function reducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 마우스처럼 가리킬 수 있는 입력 장치 (터치 화면에서는 hover·기울기 효과를 쓰지 않음)
export function finePointer(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

// 다크 모드
export function darkScheme(): boolean {
  return typeof document !== "undefined" && document.documentElement.getAttribute("data-mantine-color-scheme") === "dark";
}
