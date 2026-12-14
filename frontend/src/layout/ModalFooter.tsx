import type { ReactNode } from "react";
import { Group } from "@mantine/core";

// 모달 아래 버튼 줄 (모달 본문 여백 밖으로 붙는 줄 모양)
// 라이트 모드는 옅은 회색 바탕 + 위 구분선, 다크 글래스는 바탕 없이 은은한 위 구분선만 (index.css .modal-footer)
export function ModalFooter({ children }: { children: ReactNode }) {
  return (
    <Group className="modal-footer" justify="flex-end" gap="xs" px="lg" py="sm">
      {children}
    </Group>
  );
}
