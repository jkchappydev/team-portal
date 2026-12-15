// 포커스를 그대로 두는 키: Tab(키보드로 포커스 이동), Enter·Space(포커스된 링크·버튼 실행)
// 수정 키(Shift 등)만 눌러도 브라우저는 윤곽선을 그리므로 포커스를 풂 (Shift+Tab은 푼 자리에서 이어 이동)
const KEEP_FOCUS_KEYS = new Set(["Tab", "Enter", " "]);

// 마우스로 누른 링크·버튼에 포커스가 남은 채 키를 누르면 브라우저가 키보드 사용으로 보고 그 요소에 키보드 포커스 윤곽선을 그림
// → 마우스로 포커스된 링크·버튼에서 ESC·방향키·글자 등 다른 키를 누르면 포커스를 풀어 윤곽선이 생기지 않게
//   (Tab으로 옮긴 포커스와 Enter·Space 실행은 그대로 키보드 포커스 윤곽선을 보임)
export function installEscBlur(target: Document = document): () => void {
  let byPointer = false;
  const onPointerDown = () => { byPointer = true; };
  const onKeyDown = (e: KeyboardEvent) => {
    if (KEEP_FOCUS_KEYS.has(e.key)) {
      if (e.key === "Tab") byPointer = false;
      return;
    }
    const el = target.activeElement;
    if (!byPointer || !(el instanceof HTMLElement)) return;
    // ESC는 누를 수 있는 요소 전체, 다른 키는 일반 링크·버튼만
    // (탭·라디오·체크박스·메뉴를 여는 버튼은 마우스로 누른 뒤에도 방향키 등으로 이어서 조작하므로 그대로 둠)
    const blurTarget = e.key === "Escape"
      ? "a[href], button, [role='button'], [role='tab'], [role='checkbox'], [role='radio'], input[type='checkbox'], input[type='radio']"
      : ":is(a[href], button):not([role], [aria-haspopup], [aria-expanded])";
    if (el.matches(blurTarget)) el.blur();
  };
  target.addEventListener("pointerdown", onPointerDown, true);
  target.addEventListener("keydown", onKeyDown, true);
  return () => {
    target.removeEventListener("pointerdown", onPointerDown, true);
    target.removeEventListener("keydown", onKeyDown, true);
  };
}
