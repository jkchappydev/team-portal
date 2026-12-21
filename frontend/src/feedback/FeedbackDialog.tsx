import { useEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from "@mantine/core";
import {
  FEEDBACK_IMAGE_TYPES, FEEDBACK_MAX_IMAGE_BYTES, FEEDBACK_MAX_IMAGES, feedbackImageUrl,
} from "../api/feedback";
import type { FeedbackDto, FeedbackImageDto, FeedbackRequest } from "../api/feedback";

interface Props {
  opened: boolean;
  // 수정할 글 (없으면 등록)
  editing: FeedbackDto | null;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (request: FeedbackRequest) => void;
}

// 버그 및 건의 등록·수정 창 (제목, 내용, 이미지 여러 장)
export function FeedbackDialog({ opened, editing, pending, error, onClose, onSubmit }: Props) {
  return (
    <Modal opened={opened} onClose={onClose} title={editing ? "버그 및 건의 수정" : "버그 및 건의 작성하기"} centered size="lg">
      {/* 열 때마다 입력값을 새로 채우도록 창 내용만 다시 만듦 */}
      {opened && <FeedbackForm editing={editing} pending={pending} error={error} onClose={onClose} onSubmit={onSubmit} />}
    </Modal>
  );
}

function FeedbackForm({ editing, pending, error, onClose, onSubmit }: Omit<Props, "opened">) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [content, setContent] = useState(editing?.content ?? "");
  // 남겨 둘 기존 이미지와 새로 고른 이미지
  const [kept, setKept] = useState<FeedbackImageDto[]>(editing?.images ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ready = title.trim() !== "" && content.trim() !== "";

  // 새 이미지 미리보기 주소 (목록이 바뀌거나 창이 닫히면 해제)
  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach((preview) => URL.revokeObjectURL(preview.url)), [previews]);

  // 형식·크기·장 수를 확인해 뒤에 붙임
  const addFiles = (picked: File[]) => {
    if (picked.some((file) => !FEEDBACK_IMAGE_TYPES.includes(file.type))) {
      setFileError("PNG, JPG, GIF, WEBP 이미지만 첨부할 수 있습니다.");
      return;
    }
    if (picked.some((file) => file.size > FEEDBACK_MAX_IMAGE_BYTES)) {
      setFileError("이미지는 한 장에 10MB까지 첨부할 수 있습니다.");
      return;
    }
    if (kept.length + files.length + picked.length > FEEDBACK_MAX_IMAGES) {
      setFileError(`이미지는 글 하나에 ${FEEDBACK_MAX_IMAGES}장까지 첨부할 수 있습니다.`);
      return;
    }
    setFileError(null);
    setFiles((current) => [...current, ...picked]);
  };
  const count = kept.length + files.length;

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      if (ready) {
        onSubmit({ title: title.trim(), content: content.trim(), images: files,
          keepImageIds: editing ? kept.map((image) => image.id) : undefined });
      }
    }}>
      <Stack>
        <TextInput label="제목" required maxLength={200} value={title} data-autofocus
          onChange={(event) => setTitle(event.currentTarget.value)} />
        <Textarea label="내용" required maxLength={5000} rows={8} value={content}
          onChange={(event) => setContent(event.currentTarget.value)} />
        <Stack gap={8}>
          <Group justify="space-between" gap={8}>
            <Group gap={6} align="baseline">
              <Text size="sm" fw={500}>이미지</Text>
              <Text size="xs" c="dimmed">{count}/{FEEDBACK_MAX_IMAGES}장</Text>
            </Group>
            <Button variant="default" size="xs" disabled={count >= FEEDBACK_MAX_IMAGES} onClick={() => input.current?.click()}>
              이미지 첨부
            </Button>
          </Group>
          {count > 0 && (
            <div className="feedback-thumbs">
              {kept.map((image) => (
                <Thumb key={`kept-${image.id}`} url={feedbackImageUrl(image.id)} name={image.name}
                  onRemove={() => setKept((current) => current.filter((item) => item.id !== image.id))} />
              ))}
              {previews.map((preview, index) => (
                <Thumb key={preview.url} url={preview.url} name={preview.file.name}
                  onRemove={() => setFiles((current) => current.filter((_, i) => i !== index))} />
              ))}
            </div>
          )}
          <input ref={input} type="file" accept={FEEDBACK_IMAGE_TYPES.join(",")} multiple hidden aria-label="이미지 파일"
            onChange={(event) => {
              addFiles(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = "";
            }} />
          {fileError && <Text size="xs" c="red">{fileError}</Text>}
        </Stack>
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>취소</Button>
          <Button type="submit" loading={pending} disabled={!ready}>{editing ? "저장" : "등록"}</Button>
        </Group>
      </Stack>
    </form>
  );
}

// 첨부 이미지 작은 미리보기와 첨부 해제 버튼
function Thumb({ url, name, onRemove }: { url: string; name: string; onRemove: () => void }) {
  return (
    <div className="feedback-thumb">
      <img src={url} alt={name} />
      <ActionIcon className="feedback-thumb-remove" size="sm" radius="xl" variant="filled" color="dark"
        aria-label={`${name} 첨부 해제`} onClick={onRemove}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </ActionIcon>
    </div>
  );
}
