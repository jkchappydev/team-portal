import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent, ReactNode } from "react";
import { ImageLineIcon } from "./DefaultIcons";
import { Alert, Box, Button, Group, Popover, Tabs, Text, UnstyledButton } from "@mantine/core";
import { EmojiPicker } from "frimousse";
import { ko } from "@blocknote/core/locales";
import { uploadAttachment } from "../api/attachments";
import { ApiError } from "../api/client";
import { randomIcon } from "./pageIcon";
import { resolveEmojiData } from "./emojiData";

interface Props {
  // 선택 창을 여는 버튼
  target: (toggle: () => void) => ReactNode;
  // 현재 아이콘이 있을 때만 제거 버튼 표시
  hasIcon: boolean;
  // null이면 아이콘 제거
  onSelect: (icon: string | null) => void;
  // 업로드 이미지를 붙일 페이지 (없으면 업로드 탭을 숨김)
  documentId?: number;
}

// 아이콘으로 올릴 수 있는 이미지 (SVG는 스크립트를 포함할 수 있어 제외, 서버도 같은 기준으로 검사)
const ICON_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const MAX_ICON_IMAGE_BYTES = 5 * 1024 * 1024;

type Pending = { kind: "file"; file: File; preview: string } | { kind: "url"; url: string };

// 노션처럼 이모지 탭(본문 이모지 선택 창과 같은 목록)과 이미지 업로드 탭으로 고르는 아이콘 선택 창
export function IconPicker({ target, hasIcon, onSelect, documentId }: Props) {
  const [opened, setOpened] = useState(false);
  const [tab, setTab] = useState<string | null>("emoji");
  const targetRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  // 창 밖을 누르면 닫음: 본문 편집기가 누르기 이벤트 전파를 막으면 Popover 기본 동작이 못 받아 간헐적으로 안 닫혀,
  // 전파가 막히기 전 단계(capture)에서 직접 확인
  useEffect(() => {
    if (!opened) return;
    const onPointerDown = (event: PointerEvent) => {
      const node = event.target as Node;
      if (dropdownRef.current?.contains(node) || targetRef.current?.contains(node)) return;
      setOpened(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [opened]);

  const select = (icon: string | null) => {
    onSelect(icon);
    setOpened(false);
  };

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" width={360} shadow="md" withinPortal>
      <Popover.Target ref={targetRef}>{target(() => setOpened((v) => !v))}</Popover.Target>
      <Popover.Dropdown p={0} ref={dropdownRef}>
        <Tabs value={tab} onChange={setTab} keepMounted={false}>
          <Group justify="space-between" wrap="nowrap" px="xs" style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}>
            <Tabs.List style={{ borderBottom: 0 }}>
              <Tabs.Tab value="emoji">이모지</Tabs.Tab>
              {documentId != null && <Tabs.Tab value="upload">업로드</Tabs.Tab>}
            </Tabs.List>
            <Group gap={4} wrap="nowrap">
              {tab === "emoji" && (
                <Button size="compact-xs" variant="subtle" color="gray" onClick={() => select(randomIcon())}>무작위</Button>
              )}
              {hasIcon && (
                <Button size="compact-xs" variant="subtle" color="gray" onClick={() => select(null)}>제거</Button>
              )}
            </Group>
          </Group>
          <Tabs.Panel value="emoji">
            <EmojiPicker.Root
              className="icon-emoji-picker"
              locale="ko"
              columns={9}
              resolveEmojiData={resolveEmojiData}
              onEmojiSelect={({ emoji }) => select(emoji)}
            >
              <EmojiSearch />
              <EmojiPicker.Viewport>
                <EmojiPicker.Loading className="icon-emoji-status">{ko.emoji_picker.loading}</EmojiPicker.Loading>
                <EmojiPicker.Empty className="icon-emoji-status">{ko.emoji_picker.search_no_results}</EmojiPicker.Empty>
                <EmojiPicker.List />
              </EmojiPicker.Viewport>
              <div className="icon-emoji-footer">
                <EmojiPicker.ActiveEmoji>
                  {({ emoji }) => (
                    <div className="icon-emoji-active">
                      {emoji && <span className="icon-emoji-active-glyph">{emoji.emoji}</span>}
                      <span className="icon-emoji-active-label">{emoji ? emoji.label : `${ko.emoji_picker.search}…`}</span>
                    </div>
                  )}
                </EmojiPicker.ActiveEmoji>
                <EmojiPicker.SkinToneSelector className="icon-emoji-skin-tone" />
              </div>
            </EmojiPicker.Root>
          </Tabs.Panel>
          {documentId != null && (
            <Tabs.Panel value="upload">
              <ImageUpload documentId={documentId} onDone={select} onCancel={() => setOpened(false)} />
            </Tabs.Panel>
          )}
        </Tabs>
      </Popover.Dropdown>
    </Popover>
  );
}

// 검색 칸에 바로 입력되게 포커스 (autoFocus는 창 위치가 정해지기 전 맨 위 자리로 포커스를 옮겨 본문이 위로 스크롤됨)
function EmojiSearch() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return <EmojiPicker.Search ref={ref} placeholder={ko.emoji_picker.search} />;
}

// 이미지 파일을 고르거나 끌어다 놓거나 Ctrl+V로 이미지·https 이미지 주소를 붙여넣고 저장 (아이콘·커버 공용, 결과는 att:{ID} 또는 https 주소)
export function ImageUpload({ documentId, onDone, onCancel }: { documentId: number; onDone: (value: string) => void; onCancel: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // 파일·이미지를 끌고 탭 위에 올라와 있는 동안 놓을 자리 표시
  const [dragging, setDragging] = useState(false);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!ICON_IMAGE_TYPES.includes(file.type)) {
      setError("PNG, JPG, GIF, WEBP 이미지만 올릴 수 있습니다.");
      return;
    }
    if (file.size > MAX_ICON_IMAGE_BYTES) {
      setError("5MB 이하 이미지만 올릴 수 있습니다.");
      return;
    }
    setError(null);
    setPending({ kind: "file", file, preview: URL.createObjectURL(file) });
  };

  // 붙여넣거나 끌어 온 글자는 https 이미지 주소만 그대로 아이콘으로 씀
  const pickUrl = (text: string) => {
    if (!/^https:\/\/\S+$/.test(text) || text.length > 512) {
      setError("https로 시작하는 이미지 주소만 붙여넣을 수 있습니다.");
      return;
    }
    setError(null);
    setPending({ kind: "url", url: text });
  };

  const paste = (e: ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (file) {
      e.preventDefault();
      pickFile(file);
      return;
    }
    const text = e.clipboardData.getData("text").trim();
    if (!text) return;
    e.preventDefault();
    pickUrl(text);
  };

  // 탐색기에서 끌어 온 파일, 또는 다른 웹페이지에서 끌어 온 이미지(주소)를 받음
  const canDrop = (e: DragEvent) => ["Files", "text/uri-list", "text/plain"].some((type) => e.dataTransfer.types.includes(type));
  const dragOver = (e: DragEvent) => {
    if (!canDrop(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragging(true);
  };
  const dragLeave = (e: DragEvent<HTMLElement>) => {
    // 탭 안쪽 요소로 옮겨 갈 때는 표시 유지
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      pickFile(files.find((f) => f.type.startsWith("image/")) ?? files[0]);
      return;
    }
    // uri-list는 여러 줄일 수 있고 #으로 시작하는 줄은 주석
    const url = e.dataTransfer.getData("text/uri-list").split(/\r?\n/).find((line) => line && !line.startsWith("#"))
      ?? e.dataTransfer.getData("text/plain");
    if (url?.trim()) pickUrl(url.trim());
  };

  const save = async () => {
    if (!pending) return;
    if (pending.kind === "url") {
      onDone(pending.url);
      return;
    }
    setSaving(true);
    try {
      const uploaded = await uploadAttachment(documentId, pending.file, true);
      onDone(`att:${uploaded.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "이미지를 올리지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    // 탭 안 어디서든 Ctrl+V로 붙여넣을 수 있도록 포커스를 받는 영역
    <Box p="sm" tabIndex={0} onPaste={paste} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}
      data-autofocus style={{ outline: "none" }} aria-label="아이콘 이미지 업로드">
      <input ref={fileInput} type="file" accept={ICON_IMAGE_TYPES.join(",")} hidden aria-label="아이콘 이미지 파일"
        onChange={(e) => {
          pickFile(e.currentTarget.files?.[0]);
          e.currentTarget.value = "";
        }} />
      <UnstyledButton
        onClick={() => fileInput.current?.click()}
        w="100%"
        p="md"
        // 끌고 올라와 있으면 점선 테두리로 놓을 자리 표시
        style={{
          borderRadius: "var(--radius-md)", textAlign: "center",
          // 다크 모드에서는 어두운 회색 (예전에는 밝은 회색으로 고정돼 창 안에서 이 상자만 하얗게 보였음)
          background: dragging ? "var(--mantine-primary-color-light)" : "light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-6))",
          outline: dragging ? "2px dashed var(--mantine-primary-color-filled)" : "2px dashed transparent",
          outlineOffset: -2,
        }}
      >
        {pending ? (
          // 고른 이미지 미리보기만 보여줌 (누르면 다른 파일을 고름, 저장을 눌러야 적용)
          <Group justify="center" gap="sm">
            <img src={pending.kind === "file" ? pending.preview : pending.url} alt="" referrerPolicy="no-referrer"
              style={{ width: 48, height: 48, objectFit: "cover", borderRadius: "var(--radius-sm)" }} />
          </Group>
        ) : (
          <Group justify="center" gap={6} wrap="nowrap">
            {!dragging && <ImageLineIcon size={16} />}
            <Text size="sm">{dragging ? "여기에 놓으세요" : "이미지 업로드"}</Text>
          </Group>
        )}
      </UnstyledButton>
      <Text size="xs" c="dimmed" ta="center" mt="xs">이미지를 끌어다 놓거나 Ctrl+V로 이미지나 링크를 붙여 넣으세요.</Text>
      {error && <Alert color="red" mt="xs" p="xs">{error}</Alert>}
      <Group justify="space-between" mt="sm">
        <Button size="xs" variant="subtle" color="gray" onClick={onCancel}>취소</Button>
        <Button size="xs" disabled={!pending} loading={saving} onClick={() => void save()}>저장</Button>
      </Group>
    </Box>
  );
}
