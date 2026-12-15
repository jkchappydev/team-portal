import type { ReactNode } from "react";
import { Anchor, Avatar, Button, Group, Modal, Stack, Text } from "@mantine/core";
import type { ContactDto } from "../api/contacts";
import { formatDate } from "../documents/format";
import { useLastValue } from "../layout/useLastValue";
import { contactColor } from "./contactColor";
import { ContactEmailButton } from "./ContactEmailButton";

// 한 칸: 왼쪽 이름표, 오른쪽 값 (비었으면 -, 줄바꿈은 그대로)
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Group gap="md" align="flex-start" wrap="nowrap">
      <Text size="sm" c="dimmed" w={96} style={{ flexShrink: 0 }}>{label}</Text>
      <Text size="sm" style={{ minWidth: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} component="div">{children ?? "-"}</Text>
    </Group>
  );
}

// 한 줄 보기에서 연락처를 누르면 잘린 칸(메모 등)까지 전체 내용을 보여 주는 창
export function ContactDetailDialog({ contact, onClose, onEdit }: {
  contact: ContactDto | null;
  onClose: () => void;
  onEdit: (contact: ContactDto) => void;
}) {
  // 닫히는 동안에도 마지막 내용 유지
  const shown = useLastValue(contact);
  return (
    <Modal opened={contact !== null} onClose={onClose} centered size="lg"
      title={shown && (
        <Group gap="sm" wrap="nowrap">
          <Avatar size={32} radius="xl" variant="filled" color={contactColor(shown)}>{shown.name.slice(0, 1)}</Avatar>
          <Text fw={600}>{shown.name}</Text>
        </Group>
      )}>
      {shown && (
        <Stack gap="sm">
          <Field label="업체">{shown.company}</Field>
          <Field label="이메일">{shown.email && <ContactEmailButton email={shown.email} />}</Field>
          <Field label="전화번호 1">{shown.phone && <Anchor size="sm" href={`tel:${shown.phone}`}>{shown.phone}</Anchor>}</Field>
          <Field label="전화번호 2">{shown.phone2 && <Anchor size="sm" href={`tel:${shown.phone2}`}>{shown.phone2}</Anchor>}</Field>
          <Field label="관련 프로젝트">{shown.project}</Field>
          <Field label="메모">{shown.memo}</Field>
          <Field label="등록팀">{shown.registrationTeam}</Field>
          <Field label="최종 수정일">{formatDate(shown.updatedAt)}</Field>
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose}>닫기</Button>
            <Button onClick={() => onEdit(shown)}>연락처 수정</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
