import type { MantineTransition } from "@mantine/core";

// 드롭다운·팝오버·툴팁·모달의 열고 닫는 전환 (Mantine 전환에 CSS 변수를 넣어 화면 범위별로 움직임을 바꿈)
// 변수가 없는 화면(라이트 모드 등)은 기존 Mantine 기본 전환과 같은 모양: 드롭다운·툴팁은 흐려짐만, 모달은 위로 30px
// 다크 글래스 화면은 index.css가 변수를 넣어 열리는 쪽에서 살짝 다가오며 커지고, 닫힐 때 같은 길로 돌아감
export const popTransition: MantineTransition = {
  in: { opacity: 1, transform: "translate(0px, 0px) scale(1)" },
  out: { opacity: 0, transform: "translate(var(--pop-dx, 0px), var(--pop-dy, 0px)) scale(var(--pop-scale, 1))" },
  transitionProperty: "opacity, transform",
};

export const modalTransition: MantineTransition = {
  in: { opacity: 1, transform: "translateY(0px) scale(1)" },
  out: { opacity: 0, transform: "translateY(var(--modal-out-y, -30px)) scale(var(--modal-out-scale, 1))" },
  transitionProperty: "opacity, transform",
};

// 전환 곡선: 다크 글래스 화면은 공통 모션 곡선, 그 외는 Mantine 기본(ease)
export const MOTION_TIMING = "var(--motion-ease, ease)";
