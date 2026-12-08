// 마우스로 누른 링크·버튼에 포커스가 남은 채 ESC를 누르면 브라우저가 키보드 사용으로 보고 그 요소에 파란 테두리를 그림
// → 마우스로 포커스된 링크·버튼에서 ESC를 누르면 포커스를 풀어 테두리가 생기지 않게 (Tab으로 옮긴 포커스는 그대로)
export function installEscBlur(target: Document = document): () => void {
  let byPointer = false;
  const onPointerDown = () => { byPointer = true; };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") {
      byPointer = false;
      return;
    }
    const el = target.activeElement;
    if (!byPointer || !(el instanceof HTMLElement)) return;
    if (el.matches("a[href], button, [role='button'], [role='tab'], [role='checkbox'], [role='radio'], input[type='checkbox'], input[type='radio']")) el.blur();
  };
  target.addEventListener("pointerdown", onPointerDown, true);
  target.addEventListener("keydown", onKeyDown, true);
  return () => {
    target.removeEventListener("pointerdown", onPointerDown, true);
    target.removeEventListener("keydown", onKeyDown, true);
  };
}
