import { useGSAP } from "@gsap/react";
import { MOTION, gsap } from "./motion";
import { installNavSpotlight } from "./navSpotlight";

type QuickTo = ReturnType<typeof gsap.quickTo>;
interface Movers {
  x: QuickTo;
  y: QuickTo;
  scale: (value: number) => void;
  rotationX?: QuickTo;
  rotationY?: QuickTo;
}

// 누르면 살짝 눌리는 주요 버튼 (마우스를 따라 움직이지 않고 제자리 고정)
// 유리 주요 버튼과 같은 대상 (Mantine 기본 채운 버튼은 data-variant가 없음, 색을 지정한 버튼은 제외)
const PRESSABLE = ".home-cta:not(:disabled, [data-disabled]), .mantine-Button-root:is([data-variant=\"filled\"], :not([data-variant])):not([style*=\"--button-bg\"], :disabled, [data-disabled])";
// 마우스 위치에 따라 살짝 기울고 빛이 따라오는 카드
const TILT = ".project-card";
// 열릴 때 항목이 차례로 나타나는 드롭다운
const DROPDOWN = ".mantine-Menu-dropdown, .mantine-Popover-dropdown, .mantine-Combobox-dropdown";
const DROPDOWN_ITEM = ".mantine-Menu-item, .mantine-Combobox-option";

const TILT_DEG = 3;


// 다크 글래스 화면의 마우스 반응 모음 (버튼 눌림, 카드 기울기·빛, 드롭다운 순차 등장)
// 문서에 이벤트를 한 번만 걸어 처리하고(컴포넌트마다 따로 걸지 않음), 화면을 떠나면 모두 되돌림
export function GlassInteractions({ pointer }: { pointer: boolean }) {
  useGSAP((context) => {
    // 요소마다 이동 함수를 한 번만 만들어 재사용 (마우스를 움직일 때마다 애니메이션이 쌓이지 않게)
    const movers = new Map<HTMLElement, Movers>();
    const moversOf = (element: HTMLElement, tilt: boolean): Movers => {
      let found = movers.get(element);
      if (!found) {
        context.add(() => {
          const options = { duration: MOTION.slow, ease: MOTION.ease };
          found = {
            x: gsap.quickTo(element, "x", options),
            y: gsap.quickTo(element, "y", options),
            // quickTo는 scale 묶음 속성을 바로 받지 못해 가로·세로를 따로 움직임
            scale: ((sx: QuickTo, sy: QuickTo) => (value: number) => { sx(value); sy(value); })(
              gsap.quickTo(element, "scaleX", { duration: MOTION.normal, ease: MOTION.ease }),
              gsap.quickTo(element, "scaleY", { duration: MOTION.normal, ease: MOTION.ease })),
            ...(tilt ? {
              rotationX: gsap.quickTo(element, "rotationX", options),
              rotationY: gsap.quickTo(element, "rotationY", options),
            } : {}),
          };
          if (tilt) gsap.set(element, { transformPerspective: 700 });
          // CSS transform 전환을 끄는 표시 (GSAP과 겹치지 않게)
          element.setAttribute("data-gsap-motion", "");
        });
        movers.set(element, found!);
      }
      return found!;
    };

    let card: HTMLElement | null = null;
    let pressed: HTMLElement | null = null;

    const releaseCard = () => {
      if (!card) return;
      const m = moversOf(card, true);
      m.rotationX?.(0);
      m.rotationY?.(0);
      m.y(0);
      card.removeAttribute("data-tilt");
      card = null;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target as Element | null;
      const nextCard = target?.closest<HTMLElement>(TILT) ?? null;
      if (nextCard !== card) releaseCard();
      if (nextCard) {
        // 카드에 처음 들어올 때만 표시 (같은 카드 안에서 움직일 때는 속성을 다시 쓰지 않아 스타일 무효화를 줄임)
        if (card !== nextCard) nextCard.setAttribute("data-tilt", "");
        card = nextCard;
        const box = nextCard.getBoundingClientRect();
        const px = (event.clientX - box.left) / box.width;
        const py = (event.clientY - box.top) / box.height;
        const m = moversOf(nextCard, true);
        m.rotationY?.((px - 0.5) * 2 * TILT_DEG);
        m.rotationX?.(-(py - 0.5) * 2 * TILT_DEG);
        m.y(-2);
        // 카드 표면에 비치는 빛 위치 (CSS가 이 위치에 부드러운 반사를 그림)
        nextCard.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
        nextCard.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
      }
    };

    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const element = target?.closest<HTMLElement>(`${PRESSABLE}, ${TILT}`) ?? null;
      if (!element) return;
      pressed = element;
      moversOf(element, element.matches(TILT)).scale(element.matches(TILT) ? 0.985 : 0.975);
    };
    const onUp = () => {
      if (!pressed) return;
      moversOf(pressed, pressed.matches(TILT)).scale(1);
      pressed = null;
    };

    // 사이드바 메뉴 반사광은 GSAP 없이 CSS 변수만 갱신
    const removeNavSpotlight = pointer ? installNavSpotlight() : () => {};
    if (pointer) {
      document.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerdown", onDown, { passive: true });
      document.addEventListener("pointerup", onUp, { passive: true });
      document.addEventListener("pointercancel", onUp, { passive: true });
    }

    // 드롭다운 항목 차례로 등장 (새로 붙은 드롭다운만)
    const revealDropdown = (dropdown: Element) => {
      const items = dropdown.querySelectorAll(DROPDOWN_ITEM);
      if (items.length === 0) return;
      gsap.from(items, { autoAlpha: 0, y: -4, duration: MOTION.normal, ease: MOTION.ease,
        stagger: 0.025, clearProps: "opacity,visibility,transform" });
    };
    const observer = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches(DROPDOWN)) revealDropdown(node);
        else node.querySelectorAll(DROPDOWN).forEach(revealDropdown);
      }));
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      removeNavSpotlight();
      observer.disconnect();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      // 기울기·눌림으로 남은 변형을 지워 원래 모양으로
      movers.forEach((_m, element) => {
        gsap.killTweensOf(element);
        gsap.set(element, { clearProps: "transform" });
        element.removeAttribute("data-tilt");
        element.removeAttribute("data-gsap-motion");
      });
      movers.clear();
    };
  }, { dependencies: [pointer], revertOnUpdate: true });

  return null;
}
