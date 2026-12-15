import { useEffect, useState } from "react";
import type { BlockNoteEditor } from "@blocknote/core";
import { activeOutlineId, collectOutline, outlineIndent } from "./outline";
import type { OutlineItem } from "./outline";
import { pageScroller } from "../layout/pageScroller";

// 위쪽 줄·탭 막대에 가려지지 않게 제목을 이만큼 아래에 맞추고, 이 선을 지난 제목을 지금 읽는 부분으로 봄
const TOP_OFFSET = 120;

function headingElement(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.bn-editor .bn-block-outer[data-id="${CSS.escape(id)}"]`);
}

// 노션처럼 본문 오른쪽 가장자리에 제목마다 짧은 선, 마우스를 올리면 목차가 펼쳐지고 누르면 그 제목으로 이동
// 제목이 2개 이상일 때만, 넓은 화면에서만 보임 (index.css .page-outline)
export function PageOutline({ editor }: { editor: BlockNoteEditor<any, any, any> }) {
  const [items, setItems] = useState<OutlineItem[]>(() => collectOutline(editor.document as never));
  const [active, setActive] = useState<string | null>(null);

  // 본문이 바뀌면 목차를 다시 모음 (협업 서버에서 받은 첫 내용은 편집기가 화면에 붙은 뒤 들어와 그때 한 번 더 모음)
  useEffect(() => {
    const refresh = () => setItems(collectOutline(editor.document as never));
    const frame = requestAnimationFrame(refresh);
    const off = editor.onChange(refresh);
    return () => {
      cancelAnimationFrame(frame);
      off();
    };
  }, [editor]);

  // 스크롤할 때 지금 읽는 제목 표시 (한 프레임에 한 번만 계산)
  useEffect(() => {
    if (items.length < 2) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const tops = items.flatMap((item) => {
        const el = headingElement(item.id);
        return el ? [{ id: item.id, top: el.getBoundingClientRect().top }] : [];
      });
      setActive(activeOutlineId(tops, TOP_OFFSET + 8));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // 넓은 화면은 본문 스크롤 영역(.app-scroll), 좁은 화면은 문서가 스크롤하므로 어느 쪽이든 받도록 capture
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      cancelAnimationFrame(frame);
    };
  }, [items]);

  if (items.length < 2) return null;
  const go = (id: string) => {
    const el = headingElement(id);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - TOP_OFFSET;
    const scroller = pageScroller();
    if (scroller) scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: "smooth" });
    else window.scrollTo({ top: window.scrollY + delta, behavior: "smooth" });
  };

  return (
    <nav className="page-outline" aria-label="목차">
      {/* 평소에는 짧은 선만 (단계가 깊을수록 짧게) */}
      <div className="page-outline-marks" aria-hidden>
        {items.map((item) => (
          <span key={item.id} data-active={item.id === active || undefined}
            style={{ width: 14 - outlineIndent(items, item) * 3 }} />
        ))}
      </div>
      <div className="page-outline-panel">
        {items.map((item) => (
          <button key={item.id} type="button" data-active={item.id === active || undefined}
            style={{ paddingLeft: 10 + outlineIndent(items, item) * 12 }} onClick={() => go(item.id)}>
            {item.text}
          </button>
        ))}
      </div>
    </nav>
  );
}
