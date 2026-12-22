import { Menu } from "@mantine/core";
import type { LinkDto } from "../api/links";
import { copyText } from "../documents/clipboard";
import { showToast } from "../toast/toastStore";

// 링크 팝업 ⋯ 메뉴 항목 (사이드바 줄에는 메뉴를 두지 않고 링크를 눌러 뜨는 팝업에서만)
export function LinkMenuItems({ link, onEdit, onDelete }: { link: LinkDto; onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <Menu.Item onClick={onEdit}>링크 수정</Menu.Item>
      <Menu.Item onClick={() => {
        copyText(link.url)
          .then(() => showToast("링크를 복사했습니다"))
          .catch(() => showToast("링크를 복사하지 못했습니다"));
      }}>링크 복사</Menu.Item>
      <Menu.Divider />
      <Menu.Item color="red" onClick={onDelete}>링크 삭제</Menu.Item>
    </>
  );
}
