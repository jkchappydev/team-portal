// 사이드바 메뉴·손잡이와 서버 선택 항목의 반사광 대상
const NAV_ROW = ":is(.mantine-AppShell-navbar .mantine-NavLink-root, .sidebar-handle, .server-pick)";
// 목록형 선택 항목 반사광 대상: Select·MultiSelect·Autocomplete 옵션, 드롭다운·문맥 메뉴 항목, 팀 이동 목록, 주 고르기 목록, 편집기 블록 선택 메뉴 항목 (사용할 수 없는 항목 제외)
// 항목 모양·상태는 index.css "목록형 선택 항목 공통"과 같은 범위
export const OPTION_ROW = ":is([data-combobox-option], .mantine-Menu-item, .team-switch-option, .week-picker-row, .month-picker-option, .bn-suggestion-menu-item, .search-result):not([data-combobox-disabled], [data-disabled], :disabled)";
// 삭제 버튼(보조 버튼 모양 + 빨간 글자): 마우스를 따라오는 붉은 반사광 (색은 index.css "삭제 버튼")
const DANGER_BUTTON = ".danger-button:not(:disabled, [data-disabled])";
// 작은 아이콘 버튼(더보기·닫기·다운로드·삭제·쪽 이동·탭 닫기): 버튼 크기에 맞춘 작은 반사광 (편집기 도구 막대·사용할 수 없는 버튼 제외, 색은 index.css "작은 아이콘 버튼 반사광")
const ICON_BUTTON = ":is(.mantine-ActionIcon-root, .mantine-CloseButton-root, .mantine-Pagination-control, .app-tab-close):not(.bn-toolbar *, .bn-side-menu *, :disabled, [data-disabled])";
const SPOTLIGHT_ROW = `${NAV_ROW}, ${OPTION_ROW}, ${DANGER_BUTTON}, ${ICON_BUTTON}`;

// 사이드바 메뉴 줄·목록형 선택 항목 안에서 마우스를 따라 움직이는 반사광 (Cursor-following Spotlight)
// 문서 전체에 포인터 이동 하나만 듣고 (항목·드롭다운마다 따로 만들지 않음, Portal로 그린 드롭다운 항목도 같은 처리)
// 지금 마우스가 올라간 줄 하나에만 --glare-x·y를 쓰고 data-spotlight로 켜고 끔 (빛 모양·나타남·사라짐은 CSS)
// 좌표는 한 프레임에 한 번만 반영하고, React 상태와 GSAP은 쓰지 않음. 반환값은 정리 함수
export function installNavSpotlight(): () => void {
  let row: HTMLElement | null = null;
  let frame = 0;
  let x = 0;
  let y = 0;

  const paint = () => {
    frame = 0;
    if (!row) return;
    const box = row.getBoundingClientRect();
    row.style.setProperty("--glare-x", `${(((x - box.left) / box.width) * 100).toFixed(1)}%`);
    row.style.setProperty("--glare-y", `${(((y - box.top) / box.height) * 100).toFixed(1)}%`);
  };
  const leave = () => {
    row?.removeAttribute("data-spotlight");
    row = null;
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const next = (event.target as Element | null)?.closest<HTMLElement>(SPOTLIGHT_ROW) ?? null;
    if (next !== row) {
      leave();
      if (!next) return;
      row = next;
      // 들어온 위치에서 바로 빛이 시작되도록 좌표를 먼저 쓰고 켬
      x = event.clientX;
      y = event.clientY;
      paint();
      row.setAttribute("data-spotlight", "");
      return;
    }
    if (!row) return;
    x = event.clientX;
    y = event.clientY;
    if (!frame) frame = requestAnimationFrame(paint);
  };

  document.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  return () => {
    cancelAnimationFrame(frame);
    leave();
    document.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", leave);
  };
}
