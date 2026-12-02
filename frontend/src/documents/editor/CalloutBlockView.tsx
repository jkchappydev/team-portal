import { useLayoutEffect, useRef, useState } from "react";
import { UnstyledButton } from "@mantine/core";
import { IconPicker } from "../IconPicker";
import { firstLineCenter } from "./firstLine";

interface Props {
  blockId: string;
  icon: string;
  color: string;
  editable: boolean;
  onChangeIcon: (icon: string) => void;
  // 본문이 바뀔 때마다 부르는 구독 함수 (해제 함수를 돌려줌)
  onDocumentChange: (callback: () => void) => () => void;
}

// 접힘 여부는 토글 블록처럼 사람마다 이 브라우저에 기억 (문서를 고치지 않아 다른 사람 화면·수정 알림에 영향 없음)
const foldKey = (blockId: string) => `callout-collapsed-${blockId}`;
function readCollapsed(blockId: string): boolean {
  try {
    return window.localStorage.getItem(foldKey(blockId)) === "true";
  } catch {
    return false;
  }
}
function writeCollapsed(blockId: string, collapsed: boolean): void {
  try {
    if (collapsed) window.localStorage.setItem(foldKey(blockId), "true");
    else window.localStorage.removeItem(foldKey(blockId));
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만 접힘
  }
}

// 아이콘 칸 높이 (index.css .callout-icon-button과 같은 값)
const ICON_BOX = 28;
// 제목 크기가 바뀌는 효과(0.2초)가 끝난 뒤 한 번 더 맞춤
const AFTER_TRANSITION_MS = 250;

// 노션 콜아웃 왼쪽 이모지 (눌러서 변경), 첫 줄이 제목처럼 커져도 첫 줄 가운데에 맞춤
// 콜아웃 안의 글은 하위 블록이라 편집기가 아이콘 오른쪽 상자 안에 그림 (index.css .callout-block)
export function CalloutBlockView({ blockId, icon, color, editable, onChangeIcon, onDocumentChange }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const foldRef = useRef<HTMLButtonElement>(null);
  // 옵시디언 콜아웃처럼 첫 줄(제목)만 남기고 나머지 줄을 접음 (숨기기는 index.css가 버튼 상태를 보고 처리)
  const [collapsed, setCollapsed] = useState(() => readCollapsed(blockId));
  // 안의 줄이 두 줄 이상일 때만 접기 버튼 (줄이 늘어도 블록을 다시 그리지 않아 화면에서 직접 셈)
  const [foldable, setFoldable] = useState(false);
  const toggleFold = () => {
    setCollapsed((prev) => {
      writeCollapsed(blockId, !prev);
      return !prev;
    });
  };

  // 그릴 때마다 DOM을 새로 찾아 맞춤 (편집기가 블록 DOM을 다시 만들어도 이전 요소를 붙잡지 않음)
  useLayoutEffect(() => {
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const align = () => {
      const iconEl = ref.current;
      const callout = iconEl?.closest<HTMLElement>(".bn-block");
      if (!iconEl || !callout) return;
      const group = callout.querySelector<HTMLElement>(":scope > .bn-block-group");
      setFoldable((group?.children.length ?? 0) > 1);
      const center = group ? firstLineCenter(group, callout) : null;
      const offset = center === null ? null : Math.max(0, center - ICON_BOX / 2);
      iconEl.style.marginTop = offset === null ? "" : `${offset}px`;
      // 접기 버튼도 첫 줄 가운데에 (상자 위쪽 여백 10px 포함)
      if (foldRef.current) foldRef.current.style.top = `${10 + (offset ?? 0)}px`;
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
      clearTimeout(timer);
      timer = setTimeout(align, AFTER_TRANSITION_MS);
    };
    schedule();
    const unsubscribe = onDocumentChange(schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("resize", schedule);
    };
  }, [onDocumentChange, foldable]);

  const iconView = <span aria-hidden>{icon}</span>;
  return (
    <div ref={ref} className="callout-icon" data-callout-color={color} contentEditable={false}>
      {editable ? (
        <IconPicker
          hasIcon={false}
          // 제거를 고르면 기본 💡로 되돌림
          onSelect={(next) => onChangeIcon(next ?? "💡")}
          target={(toggle) => (
            <UnstyledButton aria-label="콜아웃 아이콘 변경" onClick={toggle} className="callout-icon-button">
              {iconView}
            </UnstyledButton>
          )}
        />
      ) : <span className="callout-icon-button">{iconView}</span>}
      {foldable && (
        <button ref={foldRef} type="button" className="callout-fold" aria-expanded={!collapsed}
          aria-label={collapsed ? "콜아웃 펼치기" : "콜아웃 접기"}
          // 누를 때 커서가 콜아웃 밖으로 옮겨지지 않게
          onMouseDown={(e) => e.preventDefault()} onClick={toggleFold}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}
            strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
