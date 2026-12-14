import { MOTION, MOTION_EASE_CSS, NAV_MOTION, reducedMotion } from "./motion";

// 다크 글래스 화면의 최상위 칸 공통 모션 (AppLayout이 GLASS_ROUTES 화면 본문에 붙임, 화면별 구현 없음)
// 대상은 최상위 칸뿐: 공통 Panel(.glass-panel)과 본문의 테두리 있는 최상위 Paper (index.css 칸 재질과 같은 기준)
// 칸 안 카드·글자·표의 행은 칸과 함께 움직이고 따로 움직이지 않음
export const PANEL_SELECTOR = ".glass-panel, .mantine-AppShell-main .mantine-Paper-root[data-with-border]:not(.mantine-Paper-root .mantine-Paper-root)";
// 레이아웃 전환은 칸 12개까지만 (카드 목록처럼 칸이 많은 화면은 바로 제자리)
const LAYOUT_PANEL_LIMIT = 12;
// 칸 사이 블록(제목·도구 줄·안내 문구)도 이 수까지만 함께 옮김
const LAYOUT_BLOCK_LIMIT = 12;

// 1. 등장: 화면에 들어올 때마다(처음 열기, 다른 메뉴에서 돌아오기, 열린 탭으로 전환) 한 번, 위에서부터 차례로 CSS(glass-panel-enter)가 재생
//    - 대상: 화면의 최상위 내용 블록. 칸은 칸 단위로, 칸을 품은 상자는 안으로 들어가 칸과 그 밖 블록(제목·도구 줄·안내 문구)을 각각
//      → 칸이 대부분인 메인과 제목·도구 줄이 칸 밖에 있는 다른 화면이 같은 모습으로 등장
//    - AppLayout이 주소(pathname)가 바뀔 때만 부르므로 데이터 갱신·검색·필터(쿼리 문자열)·다시 그리기에서는 재생하지 않음
//    - 시작 시점: 새 화면이 처음 그려지는 커밋 직후(그리기 전) 한 번. 데이터가 없으면 자리 표시와 함께 바로 재생하고 응답을 기다리지 않음
//    - 화면 머리(첫 칸 앞의 제목·도구 줄, 칸이 없으면 첫 블록)는 제목 등장(--motion-enter-title), 지연 없음
//    - 첫 칸도 지연 없이, 그 뒤 대상만 차례 간격(--motion-enter-stagger)
//    - 대상이 많으면 간격을 줄여 마지막 대상 시작이 ENTER_STAGGER_MAX_STEPS칸 분량을 넘지 않게
//    - 데이터를 받은 뒤 처음 그려지는 칸(노트북·연락처 카드 등)은 다시 등장시키지 않고 옅게 나타나기만 함 (교차 전환과 같은 시간)
//      (부모 블록이 아직 등장 중이면 함께 움직이므로 따로 재생하지 않음, 화면을 연 뒤 ENTER_WAIT_MS 안에 한 묶음만)
//    - 돌려준 stop()은 감시를 멈추고 재생 표시를 지움 (빠르게 다른 화면·탭으로 옮길 때 앞 재생 정리)
//    - 재생 중에도 그대로 누르고 입력할 수 있음 (transform·opacity만 바뀜)
const ENTER_STAGGER_MAX_STEPS = 5;
const ENTER_WAIT_MS = 2500;

export interface PanelEntrance {
  // 부른 순간 등장할 내용이 있어 바로 재생했는지 (AppLayout은 이때 본문 전체 전환을 건너뜀)
  immediate: boolean;
  stop: () => void;
}

function clearEntering(element: HTMLElement) {
  element.removeAttribute("data-entering");
  element.style.removeProperty("--enter-index");
}

// 화면 위에 떠 있는 요소(고정·절대 위치)와 크기가 없는 요소는 대상에서 뺌
function isFlowBlock(element: HTMLElement): boolean {
  if (element.offsetWidth === 0 && element.offsetHeight === 0) return false;
  const position = getComputedStyle(element).position;
  return position !== "fixed" && position !== "absolute";
}

function entranceItems(container: Element, out: HTMLElement[] = []): HTMLElement[] {
  for (const child of Array.from(container.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.matches(PANEL_SELECTOR)) out.push(child);
    else if (child.querySelector(PANEL_SELECTOR)) entranceItems(child, out);
    else if (isFlowBlock(child)) out.push(child);
  }
  return out;
}

type EnterRole = "title" | "body" | "fade";

function playItems(items: HTMLElement[], roles: EnterRole[], indexes: number[]) {
  // 앞 재생이 남은 대상은 표시를 지우고 한 번 배치를 읽어야 같은 애니메이션이 처음부터 다시 시작됨
  const stale = items.filter((item) => item.hasAttribute("data-entering"));
  if (stale.length > 0) {
    stale.forEach(clearEntering);
    void stale[0].offsetWidth;
  }
  items.forEach((item, index) => {
    const finish = (event: AnimationEvent) => {
      if (event.target !== item) return;
      clearEntering(item);
      item.removeEventListener("animationend", finish);
      item.removeEventListener("animationcancel", finish);
    };
    item.addEventListener("animationend", finish);
    item.addEventListener("animationcancel", finish);
    item.style.setProperty("--enter-index", String(indexes[index]));
    item.setAttribute("data-entering", roles[index]);
  });
}

// 화면 머리·첫 칸은 지연 없이, 그 뒤만 차례로
function playEntrance(items: HTMLElement[]) {
  const firstPanel = items.findIndex((item) => item.matches(PANEL_SELECTOR));
  // 화면 머리: 첫 칸 앞의 블록 (칸이 없으면 첫 블록), 지연 없는 마지막 대상: 첫 칸 (칸이 없으면 첫 블록)
  const headEnd = firstPanel >= 0 ? firstPanel : Math.min(1, items.length);
  const lastImmediate = Math.max(firstPanel, 0);
  const staggered = items.length - lastImmediate - 1;
  const step = staggered > 0 ? Math.min(1, ENTER_STAGGER_MAX_STEPS / staggered) : 0;
  const roles = items.map((_, index): EnterRole => (index < headEnd ? "title" : "body"));
  const indexes = items.map((_, index) => (index <= lastImmediate ? 0 : +((index - lastImmediate) * step).toFixed(3)));
  playItems(items, roles, indexes);
}

export function startPanelEntrance(root: HTMLElement): PanelEntrance {
  const clearAll = () => root.querySelectorAll<HTMLElement>("[data-entering]").forEach(clearEntering);
  let initial = entranceItems(root);
  // 칸이 아직 없어 화면 전체가 상자 하나로 잡히면(데이터를 받은 뒤 칸을 그리는 화면) 그 안의 제목·도구 줄 단위로 나눔
  while (initial.length === 1 && !initial[0].matches(PANEL_SELECTOR) && initial[0].children.length > 1) {
    initial = entranceItems(initial[0]);
  }
  if (initial.length > 0) playEntrance(initial);
  if (typeof MutationObserver === "undefined") return { immediate: initial.length > 0, stop: clearAll };
  // 처음 재생에 들어간 칸과 그 안의 칸은 다시 재생하지 않음
  const known = new Set(root.querySelectorAll<HTMLElement>(PANEL_SELECTOR));
  // 칸이 처음 나타나는 커밋 직후(그리기 전)에 새 칸 한 묶음만 재생하고 감시 종료
  const observer = new MutationObserver(() => {
    const fresh = Array.from(root.querySelectorAll<HTMLElement>(PANEL_SELECTOR)).filter((panel) => !known.has(panel));
    if (fresh.length === 0) return;
    unwatch();
    // 부모 블록이 아직 등장 중이면 그 움직임에 함께 실려 나타나므로 따로 재생하지 않음
    const alone = fresh.filter((panel) => !panel.parentElement?.closest("[data-entering]"));
    if (alone.length > 0) playItems(alone, alone.map((): EnterRole => "fade"), alone.map(() => 0));
  });
  const timer = window.setTimeout(() => unwatch(), ENTER_WAIT_MS);
  function unwatch() {
    observer.disconnect();
    window.clearTimeout(timer);
  }
  observer.observe(root, { childList: true, subtree: true });
  return {
    immediate: initial.length > 0,
    stop: () => {
      unwatch();
      clearAll();
    },
  };
}

// 2. 레이아웃 전환: 데이터가 늦게 와서 칸 높이·위치가 바뀔 때 (FLIP)
// - 브라우저가 새 배치를 계산한 직후(ResizeObserver, 그리기 전)에 바뀐 패널만 골라
//   위치는 transform(translateY), 늘어난 높이는 clip-path로 이전 모습에서 새 모습까지 이어 줌 (높이·여백 자체는 애니메이션하지 않음)
// - 줄어든 높이는 자르지 않고 아래 패널이 이전 자리에서 올라오며 빈 자리를 메움
// - 자리 표시(Skeleton)가 실제 내용으로 바뀌면 자리 표시 복사본은 옅어지고 새 내용은 나타나는 교차 전환
// - 진행 중에 또 바뀌면 지금 보이는 위치·높이에서 새 목표로 다시 이어 감 (패널끼리 지연 없이 같은 시간)
// - 첫 등장 애니메이션(CSS transform)과 겹쳐도 위치 이동은 더하기(composite: add)로 합쳐져 서로 끊지 않음
const LAYOUT_DURATION_MS = MOTION.slow * 1000;
const LAYOUT_EASING = MOTION_EASE_CSS;
// 자리 표시는 받기 시작하고 이 시간이 지나야 보이므로(index.css), 그 전에 받으면 교차 전환 없이 새 내용만 나타남
const SKELETON_DELAY_MS = 180;
const CROSSFADE_MS = NAV_MOTION.crossfadeMs;
// 교차 전환 중 겹쳐 둔 복사본 안의 자리 표시는 세지 않음
const LOADING_SELECTOR = ".mantine-Skeleton-root:not(.layout-ghost .mantine-Skeleton-root)";

interface PanelTrack {
  top: number;
  left: number;
  width: number;
  height: number;
  // 자리 표시를 보여 주기 시작한 시각 (내용이 있으면 null)
  loadingSince: number | null;
  // 자리 표시 상태의 본문 복사본과 자리 (교차 전환용)
  ghosts: { node: HTMLElement; top: number; left: number; width: number }[];
  move?: Animation;
  moveFrom: number;
  reveal?: Animation;
  revealFrom: number;
}

// 진행 중인 전환이 지금 어디까지 왔는지 (0~1, 끝났거나 없으면 1)
function progressOf(animation: Animation | undefined): number {
  const progress = animation?.effect?.getComputedTiming().progress;
  return progress == null ? 1 : progress;
}

function measure(panel: HTMLElement) {
  // offset 값은 transform을 무시한 실제 배치 위치라 등장·이동 애니메이션 중에도 목표 위치를 바로 읽음
  return { top: panel.offsetTop, left: panel.offsetLeft, width: panel.offsetWidth, height: panel.offsetHeight };
}

// 패널 본문(제목 줄 아래)의 자리 표시 상태를 복사해 둠 (내용으로 바뀌는 순간 위에 겹쳐 옅게 사라지게)
function bodyOf(panel: HTMLElement): HTMLElement[] {
  return (Array.from(panel.children) as HTMLElement[]).slice(1).filter((child) => !child.classList.contains("layout-ghost"));
}

function fadeIn(panel: HTMLElement) {
  bodyOf(panel).forEach((child) => child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CROSSFADE_MS, easing: LAYOUT_EASING }));
}

function snapshotBody(panel: HTMLElement): PanelTrack["ghosts"] {
  return bodyOf(panel).map((element) => {
    const node = element.cloneNode(true) as HTMLElement;
    node.removeAttribute("id");
    return { node, top: element.offsetTop, left: element.offsetLeft, width: element.offsetWidth };
  });
}

function crossfade(panel: HTMLElement, track: PanelTrack) {
  const timing = { duration: CROSSFADE_MS, easing: LAYOUT_EASING };
  for (const ghost of track.ghosts) {
    const layer = ghost.node;
    layer.classList.add("layout-ghost");
    layer.setAttribute("aria-hidden", "true");
    Object.assign(layer.style, { top: `${ghost.top}px`, left: `${ghost.left}px`, width: `${ghost.width}px` });
    panel.appendChild(layer);
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { ...timing, fill: "forwards" }).finished
      .catch(() => undefined)
      .finally(() => layer.remove());
  }
  fadeIn(panel);
}

export function installLayoutTransition(root: HTMLElement, selector = PANEL_SELECTOR): () => void {
  const tracks = new Map<HTMLElement, PanelTrack>();
  const observer = new ResizeObserver(() => sync());

  function sync() {
    // 위치 이동은 등장과 같은 최상위 내용 블록 전체(칸 + 칸 사이 제목·안내 문구), 높이 펼침·교차 전환은 칸만
    const panels = Array.from(root.querySelectorAll<HTMLElement>(selector));
    const blocks = entranceItems(root).filter((item) => !item.matches(selector));
    const animate = !reducedMotion() && typeof root.animate === "function"
      && panels.length <= LAYOUT_PANEL_LIMIT && blocks.length <= LAYOUT_BLOCK_LIMIT;
    const now = performance.now();
    const isPanel = new Set(panels);
    for (const panel of [...panels, ...blocks]) {
      const next = measure(panel);
      const loading = isPanel.has(panel) && panel.querySelector(LOADING_SELECTOR) !== null;
      const track = tracks.get(panel);
      if (!track) {
        observer.observe(panel);
        tracks.set(panel, { ...next, loadingSince: loading ? now : null, ghosts: loading ? snapshotBody(panel) : [], moveFrom: 0, revealFrom: 0 });
        continue;
      }
      // 창 크기·사이드바 접기처럼 폭이 바뀐 경우는 배치 전체가 바뀌므로 전환 없이 새 배치를 그대로 씀
      const resized = track.width !== next.width || track.left !== next.left;
      if (resized) {
        track.move?.cancel();
        track.reveal?.cancel();
      } else if (animate) {
        // 위치: 지금 보이는 위치(진행 중인 이동 포함)에서 새 자리로
        if (next.top !== track.top) {
          const shownTop = track.top + track.moveFrom * (1 - progressOf(track.move));
          const from = shownTop - next.top;
          track.move?.cancel();
          track.moveFrom = from;
          track.move = Math.abs(from) < 1 ? undefined : panel.animate(
            [{ transform: `translateY(${from}px)` }, { transform: "translateY(0)" }],
            { duration: LAYOUT_DURATION_MS, easing: LAYOUT_EASING, composite: "add" },
          );
        }
        // 높이: 늘어나면 지금 보이는 높이에서 아래로 펼쳐지고, 줄어들면 펼치던 것을 멈춤 (칸만)
        if (isPanel.has(panel) && next.height !== track.height) {
          const shownHeight = track.height - track.revealFrom * (1 - progressOf(track.reveal));
          const hidden = next.height - shownHeight;
          track.reveal?.cancel();
          track.reveal = undefined;
          track.revealFrom = 0;
          if (hidden >= 1) {
            const radius = getComputedStyle(panel).borderRadius || "0px";
            track.revealFrom = hidden;
            track.reveal = panel.animate(
              [{ clipPath: `inset(-1px -1px ${hidden}px -1px round ${radius})` }, { clipPath: `inset(-1px round ${radius})` }],
              { duration: LAYOUT_DURATION_MS, easing: LAYOUT_EASING },
            );
          }
        }
      }
      // 자리 표시 → 내용: 자리 표시가 이미 보였으면 교차 전환, 아니면 새 내용만 옅게 나타남
      if (track.loadingSince !== null && !loading && animate) {
        if (now - track.loadingSince >= SKELETON_DELAY_MS) crossfade(panel, track);
        else fadeIn(panel);
      }
      if (loading && track.loadingSince === null) {
        track.loadingSince = now;
        track.ghosts = snapshotBody(panel);
      } else if (!loading) {
        track.loadingSince = null;
        track.ghosts = [];
      }
      Object.assign(track, next);
    }
    // 화면에서 빠진 패널·블록은 정리
    const current = new Set<HTMLElement>([...panels, ...blocks]);
    for (const [panel, track] of tracks) {
      if (current.has(panel)) continue;
      track.move?.cancel();
      track.reveal?.cancel();
      observer.unobserve(panel);
      tracks.delete(panel);
    }
  }

  // 메인 화면 전체 높이 변화(패널 추가·제거 포함)도 받아서 다시 맞춤
  observer.observe(root);
  return () => {
    observer.disconnect();
    for (const track of tracks.values()) {
      track.move?.cancel();
      track.reveal?.cancel();
    }
    tracks.clear();
  };
}
