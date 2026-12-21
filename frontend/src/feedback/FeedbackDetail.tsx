import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { feedbackImageUrl } from "../api/feedback";
import type { FeedbackDto } from "../api/feedback";
import { openImageLightbox } from "../documents/editor/ImageLightbox";
import { formatDateTime } from "../documents/format";
import { useLastValue } from "../layout/useLastValue";
import { FeedbackDoneMark } from "./FeedbackDoneMark";

interface Props {
  // 보여 줄 글 (null이면 닫힘)
  item: FeedbackDto | null;
  // 본인 글이면 수정·삭제 버튼 표시
  mine: boolean;
  onClose: () => void;
  onEdit: (item: FeedbackDto) => void;
  onDelete: (item: FeedbackDto) => void;
}

// 버그 및 건의 상세 창 (닫히는 동안에도 내용 유지)
export function FeedbackDetail({ item, mine, onClose, onEdit, onDelete }: Props) {
  const shown = useLastValue(item);
  return (
    <Modal opened={item !== null} onClose={onClose} centered size="lg"
      title={shown && <Group gap={8} wrap="nowrap">{shown.doneAt && <FeedbackDoneMark />}<span>{shown.title}</span></Group>}>
      {shown && (
        <Stack gap="md">
          <Text size="xs" c="dimmed">
            {shown.createdByName} · {formatDateTime(shown.createdAt)}
            {shown.updatedAt !== shown.createdAt && ` · 수정 ${formatDateTime(shown.updatedAt)}`}
          </Text>
          <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{shown.content}</Text>
          {/* 첨부 이미지: 누르면 크게 보기 */}
          {shown.images.length > 0 && (
            <div className="feedback-thumbs">
              {shown.images.map((image) => (
                <button key={image.id} type="button" className="feedback-thumb feedback-thumb-open" aria-label={`${image.name} 크게 보기`}
                  onClick={() => openImageLightbox({ url: feedbackImageUrl(image.id), name: image.name })}>
                  <img src={feedbackImageUrl(image.id)} alt={image.name} loading="lazy" />
                </button>
              ))}
            </div>
          )}
          {shown.doneAt && (
            <Text size="xs" c="dimmed">완료 {formatDateTime(shown.doneAt)}{shown.doneByName && ` · ${shown.doneByName}`}</Text>
          )}
          {mine && (
            <Group justify="flex-end">
              <Button variant="default" className="danger-button" onClick={() => onDelete(shown)}>삭제</Button>
              <Button variant="default" onClick={() => onEdit(shown)}>수정</Button>
            </Group>
          )}
        </Stack>
      )}
    </Modal>
  );
}
