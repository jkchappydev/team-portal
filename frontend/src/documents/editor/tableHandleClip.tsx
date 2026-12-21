import { useLayoutEffect, useRef } from "react";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { ExtendButton, TableHandle, useExtensionState } from "@blocknote/react";
import type { ExtendButtonProps, TableHandleProps } from "@blocknote/react";

// 표 손잡이·행/열 추가 버튼(+)을 그 표의 가로 스크롤 영역 안으로 잘라 보임
// BlockNote는 이 버튼들을 표 밖 공통 레이어에 띄워 표 위치(표 전체 폭)에 맞추므로, 넓은 표를 가로로 스크롤하면
// 아래 + 막대와 가려진 행의 손잡이가 사이드바 위까지 삐져나옴 → 표 감싸기(.tableWrapper) 좌우 경계 밖은 잘라냄(누름도 막힘)
// 위아래는 자르지 않음 (열 손잡이는 표 위 테두리에 걸쳐 있고 + 막대는 표 아래 여백에 있음)
function useClipToTable() {
  const ref = useRef<HTMLDivElement>(null);
  const blockId = useExtensionState(TableHandlesExtension)?.block?.id;
  useLayoutEffect(() => {
    // 떠 있는 레이어(위치를 잡는 상자)는 감싼 요소의 부모
    const layer = ref.current?.parentElement;
    if (!layer || !blockId) return undefined;
    let frame = 0;
    const clip = () => {
      const wrapper = document.querySelector(`[data-id="${CSS.escape(blockId)}"] .tableWrapper`);
      if (wrapper) {
        const area = wrapper.getBoundingClientRect();
        const box = layer.getBoundingClientRect();
        const left = Math.max(0, area.left - box.left);
        const right = Math.max(0, box.right - area.right);
        layer.style.clipPath = left > 0 || right > 0 ? `inset(-100px ${right}px -100px ${left}px)` : "";
      }
      // 표 스크롤·손잡이 이동을 따라가도록 보이는 동안 매 프레임 다시 계산
      frame = requestAnimationFrame(clip);
    };
    clip();
    return () => {
      cancelAnimationFrame(frame);
      layer.style.clipPath = "";
    };
  }, [blockId]);
  return ref;
}

export function ClippedTableHandle(props: TableHandleProps) {
  const ref = useClipToTable();
  return <div ref={ref} style={{ display: "contents" }}><TableHandle {...props} /></div>;
}

export function ClippedExtendButton(props: ExtendButtonProps) {
  const ref = useClipToTable();
  return <div ref={ref} style={{ display: "contents" }}><ExtendButton {...props} /></div>;
}
