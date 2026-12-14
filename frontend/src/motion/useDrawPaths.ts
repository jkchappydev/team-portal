import { useRef } from "react";
import type { RefObject } from "react";
import { MOTION, darkScheme, gsap, reducedMotion, useGSAP } from "./motion";

// 차트 선이 처음 그려질 때 왼쪽부터 따라 그려지는 효과 (다크 모드, 차트마다 처음 한 번만)
// 이후 주기적으로 값이 갱신될 때는 다시 그리지 않음
export function useDrawPaths(svg: RefObject<SVGSVGElement | null>, ready: boolean) {
  const drawn = useRef(false);
  useGSAP(() => {
    const root = svg.current;
    if (!ready || drawn.current || !root || !darkScheme() || reducedMotion()) return;
    const lines = Array.from(root.querySelectorAll<SVGGeometryElement>("polyline, path"))
      .filter((line) => typeof line.getTotalLength === "function");
    if (lines.length === 0) return;
    drawn.current = true;
    lines.forEach((line) => {
      const length = line.getTotalLength();
      if (!length) return;
      gsap.fromTo(line, { strokeDasharray: length, strokeDashoffset: length },
        { strokeDashoffset: 0, duration: MOTION.shine * 1.5, ease: MOTION.ease, clearProps: "strokeDasharray,strokeDashoffset" });
    });
  }, { dependencies: [ready], scope: svg });
}
