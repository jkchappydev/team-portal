import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AppShell, Box, Overlay, Tooltip, Transition, UnstyledButton } from "@mantine/core";
import { useDisclosure, useHotkeys, useLocalStorage, useMediaQuery } from "@mantine/hooks";
import { Outlet, useLocation } from "react-router-dom";
import { ImageLightbox } from "../documents/editor/ImageLightbox";
import { useCurrentUser } from "../user/currentUser";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { AppTabBar } from "./AppTabBar";
import { NewCsToasts } from "../home/NewCsToasts";
import { prefersReducedMotion } from "./reorderAnimation";
import { installDragAutoScroll } from "./dragAutoScroll";
import { MOTION, gsap } from "../motion/motion";
import { useGlassMotion } from "../motion/useGlassMotion";
import { GlassHalo } from "../motion/GlassHalo";
import { GlassInteractions } from "../motion/GlassInteractions";
import { installLayoutTransition, startPanelEntrance } from "../motion/panelMotion";
import { installGlassNesting } from "./glassNesting";
import { PageLoadContext } from "./pageLoad";
import type { PageLoad } from "./pageLoad";

// 다른 화면으로 옮길 때 본문이 옅게 나타나는 시간 (길면 오히려 느려 보여 짧게)
const PAGE_FADE_MS = 120;

export function AppLayout() {
  const { user } = useCurrentUser();
  const { pathname } = useLocation();
  // 페이지·파일·일정 화면은 자체 좌우 여백이 있어 그대로 두고, 나머지 메뉴 화면은 사이드바와 좌우·위쪽 여백을 더 둠
  const ownPadding = /^\/(documents|files|wbs|spaces)\//.test(pathname);
  // 주소가 바뀌면 본문을 다시 만들지 않고 투명도만 0에서 1로 (사이드바는 그대로)
  const mainRef = useRef<HTMLDivElement>(null);
  // 글래스 범위·화면 전환 모션 사용 여부 (다크·라이트 공통)
  const motion = useGlassMotion();
  const motionTransitionsRef = useRef(motion.transitions);
  // 칸 첫 등장을 쓰는 화면인지 (글래스 + 칸 모션 화면 + 동작 줄이기 아님)
  const motionEnterRef = useRef(motion.glass && motion.panels);
  useLayoutEffect(() => {
    motionTransitionsRef.current = motion.transitions;
    motionEnterRef.current = motion.glass && motion.panels;
  });
  // 글래스 재질 범위를 문서 맨 위(html)에 표시 (index.css html[data-glass])
  // CSS html:has(...)는 스타일을 다시 계산할 때마다 문서 전체를 뒤져 마우스 반응이 무거워져서 속성으로 대신함
  useLayoutEffect(() => {
    if (!motion.design) return;
    const root = document.documentElement;
    root.setAttribute("data-glass", "");
    return () => root.removeAttribute("data-glass");
  }, [motion.design]);
  // 배경 원호 조명을 쓰는지 표시 (끈 경우 index.css가 정적 상단 빛으로 바탕 깊이를 대신함)
  useLayoutEffect(() => {
    if (!motion.halo) return;
    const root = document.documentElement;
    root.setAttribute("data-glass-halo", "");
    return () => root.removeAttribute("data-glass-halo");
  }, [motion.halo]);
  // 칸 모션 화면의 레이아웃 전환: 데이터가 늦게 와서 칸 높이·위치가 바뀌면 부드럽게 이어 줌 (GLASS_ROUTES panels)
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!motion.panels || !main || typeof ResizeObserver === "undefined") return;
    return installLayoutTransition(main);
  }, [motion.panels, pathname]);
  // 다크 글래스 칸 화면(편집 화면 제외): 칸 안 카드·줄의 곡률을 칸 곡률과 여백에 맞춤 (칸마다 여백을 재서 index.css 중첩 유리 표면 규칙이 씀)
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!motion.design || !motion.panels || !main) return;
    return installGlassNesting(main);
  }, [motion.design, motion.panels]);
  // 좁은 화면(sm 미만)은 사이드바를 닫아 두고 위쪽 메뉴 버튼으로 열고 닫음
  const [navOpened, { toggle: toggleNav, close: closeNav }] = useDisclosure(false);
  // 좁은 화면은 사이드바를 서랍처럼 열고 닫고, 위쪽 줄에 메뉴 버튼을 둠
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  // 넓은 화면은 사이드바를 접어 본문을 넓게 쓸 수 있음 (접힘 여부는 이 브라우저에 기억)
  const [desktopCollapsed, setDesktopCollapsed] = useLocalStorage({ key: "portal.sidebarCollapsed", defaultValue: false });
  const toggleDesktopNav = () => setDesktopCollapsed((v) => !v);
  useHotkeys([["mod+\\", () => { if (!mobile) toggleDesktopNav(); }]]);
  // 다른 화면으로 옮기면 열린 사이드바를 닫아 본문이 보이게 함
  useEffect(() => {
    closeNav();
  }, [pathname, closeNav]);
  // 끌어서 옮기는 동안 화면 위·아래 가장자리에 가면 자동 스크롤 (본문 블록·사이드바·표 공통)
  useEffect(() => installDragAutoScroll(), []);
  // 좁은 화면에서 사이드바가 열려 있는 동안은 덮인 본문이 스크롤되지 않게 페이지 스크롤을 잠금
  // (사이드바 메뉴 목록은 자체 스크롤 영역이라 그대로 스크롤됨)
  useEffect(() => {
    if (!mobile || !navOpened) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [mobile, navOpened]);
  // 화면 등장 (화면별 구현 없음): 주소가 바뀔 때, 또는 필수 데이터를 기다린 화면이 완성된 내용을 처음 그렸을 때(PageGate reveal) 한 번
  // 돌려준 함수로 진행 중인 등장을 멈춤 (빠르게 다른 화면·탭으로 옮길 때 앞 재생 정리)
  const playEnter = (main: HTMLElement): (() => void) => {
    if (prefersReducedMotion()) return () => {};
    // 칸 모션 화면(다크 글래스)은 칸 차례 등장 (motion/panelMotion.ts)
    // 칸이 있으면 본문 전체 전환은 하지 않고(부모와 칸이 함께 움직이지 않게), 칸이 아직 없으면 본문은 옅게만 나타나고 칸은 나타날 때 등장
    if (motionEnterRef.current) {
      const entrance = startPanelEntrance(main);
      if (entrance.immediate || typeof main.animate !== "function") return entrance.stop;
      const fade = main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: PAGE_FADE_MS, easing: "ease-out" });
      return () => {
        entrance.stop();
        fade.cancel();
      };
    }
    // 칸 모션이 없는 화면: 옅게 나타나며 살짝 떠오름 (앞 전환이 끝나기 전에 옮기면 앞 것을 멈추고 새로 시작)
    if (motionTransitionsRef.current) {
      const tween = gsap.fromTo(main, { autoAlpha: 0, y: 6 },
        { autoAlpha: 1, y: 0, duration: MOTION.slow, ease: MOTION.ease, overwrite: true, clearProps: "opacity,visibility,transform" });
      return () => { tween.kill(); gsap.set(main, { clearProps: "opacity,visibility,transform" }); };
    }
    if (typeof main.animate !== "function") return () => {};
    const fade = main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: PAGE_FADE_MS, easing: "ease-out" });
    return () => fade.cancel();
  };
  const playEnterRef = useRef(playEnter);
  useLayoutEffect(() => {
    playEnterRef.current = playEnter;
  });
  // 지금 재생 중인 등장 정리 함수와, 필수 데이터를 기다리는 화면 수 (layout/PageGate)
  const enterStopRef = useRef<(() => void) | null>(null);
  const heldRef = useRef(new Set<object>());
  const restartEnter = () => {
    enterStopRef.current?.();
    enterStopRef.current = null;
    const main = mainRef.current;
    if (main) enterStopRef.current = playEnterRef.current(main);
  };
  const restartEnterRef = useRef(restartEnter);
  useLayoutEffect(() => {
    restartEnterRef.current = restartEnter;
  });
  // 화면이 필수 데이터를 기다리는 동안(로딩 표시 중)은 등장을 미루고, 다 받은 커밋 직후(그리기 전)에 완성된 화면으로 등장
  // (화면의 PageGate가 부모인 이 레이아웃보다 먼저 hold를 부르므로 같은 커밋의 주소 변경 등장보다 앞섬)
  const pageLoad = useMemo<PageLoad>(() => ({
    path: pathname,
    hold: () => {
      const token = {};
      heldRef.current.add(token);
      return () => { heldRef.current.delete(token); };
    },
    reveal: () => restartEnterRef.current(),
  }), [pathname]);
  useLayoutEffect(() => {
    // 기다리는 화면이면 지금은 로딩 표시만 (등장은 reveal에서)
    if (heldRef.current.size === 0) restartEnterRef.current();
    return () => {
      enterStopRef.current?.();
      enterStopRef.current = null;
    };
  }, [pathname]);
  // 글래스 범위에 들어오거나 나갈 때 사이드바·상단 바도 재질이 바뀌므로 본문과 함께 옅게 다시 나타남
  // (메인 안팎이 아닌 일반 화면 이동에서는 사이드바·상단 바가 그대로라 움직이지 않음, 누르는 메뉴가 깜박이지 않게)
  const glassRef = useRef(motion.glass);
  useLayoutEffect(() => {
    const was = glassRef.current;
    glassRef.current = motion.glass;
    if (was === motion.glass || !motion.transitions) return;
    const chrome = document.querySelectorAll<HTMLElement>(".mantine-AppShell-navbar, .mantine-AppShell-header");
    const tween = gsap.fromTo(chrome, { opacity: 0.55 },
      { opacity: 1, duration: MOTION.slow, ease: MOTION.ease, overwrite: true, clearProps: "opacity" });
    return () => { tween.kill(); gsap.set(chrome, { clearProps: "opacity" }); };
  }, [motion.glass, motion.transitions]);
  // 스크롤바 자리는 index.css(html scrollbar-gutter: stable)가 늘 비워 두므로,
  // 모달이 배경 스크롤을 막을 때 고정 헤더 오른쪽을 스크롤바 폭만큼 더 당기는 기본 보정은 끔 (두 번 보정되어 헤더가 좁아짐)
  return <AppShell
    offsetScrollbars={false}
    header={{ height: { base: 48, sm: 56 } }}
    navbar={{ width: 260, breakpoint: "sm", collapsed: { mobile: !navOpened, desktop: desktopCollapsed } }}
    padding="md">
    {/* 다크 글래스 화면: 배경 원호 조명과 마우스 반응 (범위 밖 화면으로 가면 정리됨) */}
    {motion.halo && <GlassHalo animate={motion.haloMotion} />}
    {motion.glass && <GlassInteractions pointer={motion.pointer} />}
    {/* 화면 맨 위 한 줄: 포털 이름·검색·알림·내 정보 (좁은 화면은 사이드바 여는 메뉴 버튼 포함) */}
    <AppShell.Header>
      <TopBar user={user} mobile={mobile} navOpened={mobile ? navOpened : !desktopCollapsed}
        onToggleNav={mobile ? toggleNav : toggleDesktopNav} />
    </AppShell.Header>
    <AppShell.Navbar><Sidebar user={user} /></AppShell.Navbar>
    {/* 넓은 화면: 사이드바 접기·펼치기 손잡이를 사이드바 오른쪽 경계 세로 가운데에 (접으면 화면 왼쪽 끝에 붙음, Ctrl+\ 도 같음) */}
    {!mobile && (
      <Tooltip label={`${desktopCollapsed ? "사이드바 펼치기" : "사이드바 접기"} (Ctrl + \\)`} position="right" withArrow openDelay={300}>
        <UnstyledButton className="sidebar-handle" data-collapsed={desktopCollapsed || undefined} onClick={toggleDesktopNav}
          aria-expanded={!desktopCollapsed} aria-label={desktopCollapsed ? "사이드바 펼치기" : "사이드바 접기"}>
          <svg width="8" height="8" viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.8}
            strokeLinecap="round" strokeLinejoin="round">
            <path d={desktopCollapsed ? "M4.5 2.5 8 6l-3.5 3.5" : "M7.5 2.5 4 6l3.5 3.5"} />
          </svg>
        </UnstyledButton>
      </Tooltip>
    )}
    {/* 좁은 화면: 사이드바(80%, index.css)가 열리면 남은 본문을 어둡게 덮고, 누르면 닫음 (사이드바 z-index 101 바로 아래) */}
    <Transition mounted={mobile && navOpened} transition="fade" duration={200}>
      {(styles) => (
        <Overlay fixed zIndex={100} color="#000" backgroundOpacity={0.35} onClick={closeNav} data-testid="nav-overlay"
          // 덮개 위에서 손가락으로 끌어도 뒤 본문이 움직이지 않게 (iOS Safari는 overflow 잠금만으로 부족)
          style={{ ...styles, top: "var(--app-shell-header-height, 0px)", touchAction: "none" }} />
      )}
    </Transition>
    {/* 메뉴 화면은 회색 바탕 위에 흰 칸, 페이지·파일·일정 편집 화면은 흰 바탕 */}
    <AppShell.Main className={ownPadding ? undefined : "app-main-muted"}>
      {/* 넓은 화면 전용 탭 막대: 본문 영역 맨 위, 스크롤 영역 바깥이라 화면 오른쪽 끝까지 채워짐 (좁은 화면은 공간이 좁아 두지 않음) */}
      {!mobile && user && <AppTabBar />}
      {/* 넓은 화면은 탭 막대 아래 본문만 스크롤하고 스크롤바 자리를 늘 비워 둠 (index.css .app-scroll), 좁은 화면은 감싸기만 하고 문서 전체 스크롤 그대로 */}
      <div className="app-scroll" data-testid="app-scroll">
      {/* 메뉴 화면은 위쪽도 왼쪽과 같은 여백, 아래쪽도 위쪽과 같은 여백 (모든 화면 공통, 사이드바 제외) */}
      {user && (
        <Box ref={mainRef} px={ownPadding ? 0 : { base: 0, sm: 24 }} pt={ownPadding ? 0 : { base: 0, sm: 24 }}
          pb={ownPadding ? 0 : { base: 0, sm: 24 }}>
          <PageLoadContext.Provider value={pageLoad}>
            <Outlet />
          </PageLoadContext.Provider>
        </Box>
      )}
      </div>
      {/* 새로 접수된 CS 토스트 (모든 화면) */}
      {user && <NewCsToasts />}
      {/* 본문 이미지 펼쳐보기 창 (편집기 도구 막대의 펼치기 버튼이 엶) */}
      <ImageLightbox />
    </AppShell.Main>
  </AppShell>;
}
