type Listener = (message: string) => void;

const listeners = new Set<Listener>();

// 화면 중앙 상단 알림 표시 요청 (Toaster가 구독). 알림 문구는 끝에 마침표를 붙이지 않음 (서버 오류 문장도 지워서 표시)
export function showToast(message: string): void {
  const text = message.replace(/\.+\s*$/, "");
  listeners.forEach((listener) => listener(text));
}

export function subscribeToast(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
