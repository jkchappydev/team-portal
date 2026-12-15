import { Checkbox, Modal, Popover, Radio, Tooltip, createTheme, localStorageColorSchemeManager } from "@mantine/core";
import { MOTION_TIMING, modalTransition, popTransition } from "./motion/transitions";

// 화면 테마 선택값 저장 키 (index.html 초기 스크립트와 같은 값 사용)
export const COLOR_SCHEME_STORAGE_KEY = "portal.colorScheme";

export const colorSchemeManager = localStorageColorSchemeManager({ key: COLOR_SCHEME_STORAGE_KEY });

// 앱 테마: 라이트 모드 기본 글자색을 순검정 대신 시안의 짙은 회색(#212529)으로
// 창을 닫아도 연 버튼으로 포커스를 되돌리지 않음: ESC(키보드)로 닫으면 브라우저가 키보드 포커스로 보고 그 버튼에 파란 테두리를 남김
export const appTheme = createTheme({
  black: "#212529",
  // 다크 모드 강조 파랑: 기본(8번)은 검정 바탕에 묻혀 밝은 4번으로 (그 위 글자·체크 표시 색은 index.css)
  primaryShade: { light: 6, dark: 4 },
  // 모서리 곡률 단계: Mantine 기본(2·4·8·16·32px)보다 약 25% 낮춤 (index.css :root --radius-* 토큰과 같은 정책, xl은 둥근 배지·버튼이 그대로 둥글게 남는 크기)
  radius: { xs: "0.125rem", sm: "0.1875rem", md: "0.375rem", lg: "0.75rem", xl: "1.5rem" },
  components: {
    // 열고 닫는 전환: 시간은 Mantine 기본값 그대로, 모양만 화면 범위별 CSS 변수로 (motion/transitions.ts)
    Modal: Modal.extend({ defaultProps: { returnFocus: false,
      transitionProps: { transition: modalTransition, duration: 200, timingFunction: MOTION_TIMING } } }),
    Popover: Popover.extend({ defaultProps: { transitionProps: { transition: popTransition, duration: 150, timingFunction: MOTION_TIMING } } }),
    Tooltip: Tooltip.extend({ defaultProps: { transitionProps: { transition: popTransition, duration: 100, timingFunction: MOTION_TIMING } } }),
    // 체크박스·라디오 선택 색은 파랑 대신 회색 계열 (값은 index.css의 --control-checked, 라이트·다크 다름)
    Checkbox: Checkbox.extend({ defaultProps: { color: "var(--control-checked)" } }),
    Radio: Radio.extend({ defaultProps: { color: "var(--control-checked)" } }),
  },
});
