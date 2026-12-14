import { useRef } from "react";
import { MOTION, gsap, useGSAP } from "./motion";

// 원호가 천천히 떠도는 경로 (화면 크기 대비 비율, 마지막 점이 처음 점으로 돌아와 끊김 없이 반복)
const DRIFT = [
  { x: -0.018, y: 0.012 },
  { x: 0.006, y: 0.022 },
  { x: 0.022, y: -0.008 },
  { x: 0.004, y: -0.02 },
  { x: 0, y: 0 },
];

// 45초 한 바퀴를 나누는 표본 수 (0.25초 간격, 사이는 직선으로 이어 곡선 경로와 차이가 보이지 않음)
const SAMPLES = 180;
// 화면에 반영하는 간격 (ms): 45초에 수십 px만 움직이는 흐린 빛이라 초당 10번이면 한 번에 0.3px 남짓이라 끊김이 보이지 않음
// 매 프레임 움직이면 화면 전체 합성과 위쪽 유리(상단 바·탭 줄)의 뒤 흐림이 초당 60번 다시 계산되어 GPU 사용이 커짐
const UPDATE_MS = 100;
// 가장 밝을 때 기본 밝기(CSS .glass-halo opacity)보다 얼마나 밝아지는지 (기본 밝기를 낮추면 최고 밝기도 같은 비율로 낮아짐)
const PEAK_RATIO = 1 / 0.92;
// 화면을 연 뒤 움직임을 시작하기까지 (칸 첫 등장·첫 데이터 표시가 끝난 뒤 시작해 첫 화면 그리기와 겹치지 않게, 그동안은 제자리 조명)
const START_DELAY_MS = 1000;

interface HaloFrame {
  x: number;
  y: number;
  rotation: number;
  scale: number;
  opacity: number;
}

// 화면 배경 원호 조명 (Large Elliptical Halo)
// 화면 밖 오른쪽 아래를 중심으로 한 거대한 타원의 위쪽 둘레를 미리 흐려 둔 이미지(public/glass-halo.png)를 깔고,
// GSAP 타임라인으로 만든 곡선 경로 이동·회전·밝기를 transform·opacity로만 재생 (매 프레임 다시 흐리지 않음)
export function GlassHalo({ animate }: { animate: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  // 곡선 경로 이동 + 회전·크기·밝기 변화를 한 타임라인으로 만든 뒤 표본으로 뽑아 45초 반복 재생 (화면을 떠나면 정리)
  useGSAP(() => {
    const halo = root.current;
    if (!halo || !animate) return;
    const clock = { elapsed: 0, last: performance.now(), timer: 0, start: 0, stop: (): void => undefined };
    clock.start = window.setTimeout(() => { clock.stop = startDrift(halo, clock); }, START_DELAY_MS);
    return () => {
      window.clearTimeout(clock.start);
      clock.stop();
    };
  }, { scope: root, dependencies: [animate], revertOnUpdate: true });

  return <div ref={root} className="glass-halo" aria-hidden />;
}

interface HaloClock {
  elapsed: number;
  last: number;
  timer: number;
}

// 경로 표본을 만들고 재생 시작, 멈추는 함수를 돌려줌
function startDrift(halo: HTMLDivElement, clock: HaloClock): () => void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const base = Number.parseFloat(getComputedStyle(halo).opacity) || 1;
  const timeline = gsap.timeline({ paused: true, defaults: { ease: MOTION.easeInOut } });
  timeline
    .to(halo, {
      motionPath: { path: DRIFT.map((p) => ({ x: p.x * w, y: p.y * h })), curviness: 1.4 },
      duration: MOTION.ambient,
      ease: "none",
    }, 0)
    .to(halo, { rotation: -2.5, scale: 1.04, opacity: Math.min(1, base * PEAK_RATIO), duration: MOTION.ambient / 2, yoyo: true, repeat: 1 }, 0);

  // 경로 계산만 GSAP이 하고 재생은 GSAP 시계 밖에서: 시계를 계속 돌리면 매 프레임 스타일·레이어 계산이 생김
  const frames: HaloFrame[] = [];
  for (let i = 0; i <= SAMPLES; i += 1) {
    timeline.progress(i / SAMPLES);
    frames.push({
      x: Number(gsap.getProperty(halo, "x")),
      y: Number(gsap.getProperty(halo, "y")),
      rotation: Number(gsap.getProperty(halo, "rotation")),
      scale: Number(gsap.getProperty(halo, "scale")),
      opacity: Number(gsap.getProperty(halo, "opacity")),
    });
  }
  timeline.kill();
  gsap.set(halo, { clearProps: "all" });
  // 기다리는 동안의 제자리 모습(변형 없음)과 가장 가까운 지점부터 시작해 움직임이 시작될 때 튀지 않게
  let startIndex = 0;
  let nearest = Infinity;
  frames.forEach((frame, index) => {
    const distance = Math.hypot(frame.x, frame.y) + Math.abs(frame.rotation) * 10 + Math.abs(frame.scale - 1) * 400;
    if (distance < nearest) {
      nearest = distance;
      startIndex = index;
    }
  });

  // 경과 시간에 맞는 두 표본 사이를 이어 transform·opacity만 갱신
  const cycle = MOTION.ambient * 1000;
  const apply = (elapsed: number) => {
    const position = ((elapsed % cycle) / cycle) * SAMPLES;
    const index = Math.floor(position);
    const t = position - index;
    const a = frames[index];
    const b = frames[Math.min(index + 1, SAMPLES)];
    const mix = (key: keyof HaloFrame) => a[key] + (b[key] - a[key]) * t;
    halo.style.transform = `translate(${mix("x").toFixed(2)}px, ${mix("y").toFixed(2)}px) rotate(${mix("rotation").toFixed(3)}deg) scale(${mix("scale").toFixed(4)})`;
    halo.style.opacity = mix("opacity").toFixed(3);
  };

  // 브라우저 탭이 숨겨지면 멈추고, 다시 보이면 멈춘 자리부터 이어감
  clock.elapsed = (startIndex / SAMPLES) * cycle;
  const step = () => {
    const now = performance.now();
    clock.elapsed += Math.min(now - clock.last, UPDATE_MS * 4);
    clock.last = now;
    apply(clock.elapsed);
  };
  const run = () => {
    window.clearInterval(clock.timer);
    if (document.hidden) return;
    clock.last = performance.now();
    clock.timer = window.setInterval(step, UPDATE_MS);
  };
  apply(clock.elapsed);
  run();
  document.addEventListener("visibilitychange", run);
  return () => {
    window.clearInterval(clock.timer);
    document.removeEventListener("visibilitychange", run);
    halo.style.removeProperty("transform");
    halo.style.removeProperty("opacity");
  };
}
