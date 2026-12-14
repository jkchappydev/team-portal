import { useState, type ReactNode } from "react";
import {
  ActionIcon, Alert, Anchor, Avatar, Box, Button, Group, Menu, Modal, Paper, SegmentedControl, SimpleGrid, Stack, Table, Text, TextInput, UnstyledButton, VisuallyHidden,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CONTACTS_KEY, deleteContact, listContacts } from "../api/contacts";
import type { ContactDto } from "../api/contacts";
import { ContactDialog } from "./ContactDialog";
import { ContactDetailDialog } from "./ContactDetailDialog";
import { contactColor } from "./contactColor";
import { formatDate } from "../documents/format";
import { useLastValue } from "../layout/useLastValue";
import { PageHeader, PAGE_MAX_WIDTH, PageTitle } from "../layout/PageTitle";
import { PageGate } from "../layout/PageGate";

// 검색어가 이름·업체·이메일·전화번호 1·2·관련 프로젝트·메모·등록팀 중 하나에 들어 있으면 표시
function matches(contact: ContactDto, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  return [contact.name, contact.company, contact.email, contact.project, contact.memo, contact.registrationTeam]
    .some((value) => value?.toLowerCase().includes(q))
    || (digits.length > 0 && [contact.phone, contact.phone2].some((phone) => (phone ?? "").replace(/\D/g, "").includes(digits)));
}

type SortKey = "name" | "company" | "project";
type SortState = { key: SortKey; direction: "asc" | "desc" };

// 같은 버튼을 다시 누르면 오름차순·내림차순을 번갈아, 다른 버튼은 오름차순부터
function nextSort(current: SortState, key: SortKey): SortState {
  if (current.key !== key) return { key, direction: "asc" };
  return { key, direction: current.direction === "asc" ? "desc" : "asc" };
}

// 가나다순 정렬, 빈 값은 방향과 관계없이 맨 뒤
function sortContacts(contacts: ContactDto[], sort: SortState): ContactDto[] {
  return [...contacts].sort((a, b) => {
    const x = a[sort.key] ?? "";
    const y = b[sort.key] ?? "";
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    const order = x.localeCompare(y, "ko", { numeric: true });
    return sort.direction === "asc" ? order : -order;
  });
}

// 눌러서 정렬하는 버튼 (정렬 중인 기준에 방향 표시)
function SortButton({ label, direction, onClick }: { label: string; direction: "asc" | "desc" | null; onClick: () => void }) {
  return (
    <UnstyledButton onClick={onClick} fz="sm" fw={600} aria-label={`${label} 정렬`} className="sort-header"
      data-active={direction ? true : undefined}
      aria-pressed={direction !== null}>
      {label}
      <SortIcon direction={direction} />
    </UnstyledButton>
  );
}

// 위·아래 꺾쇠 한 쌍: 정렬 방향 쪽만 진하게, 정렬 전에는 둘 다 흐리게
function SortIcon({ direction }: { direction: "asc" | "desc" | null }) {
  return (
    <svg className="sort-icon" width="10" height="14" viewBox="0 0 10 14" aria-hidden fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 5.5 5 2.5l3 3" data-on={direction === "asc" ? true : undefined} />
      <path d="M2 8.5l3 3 3-3" data-on={direction === "desc" ? true : undefined} />
    </svg>
  );
}

// 카드 안 연락 수단 아이콘 (메일·전화)
function MailIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  );
}

// 카드 안 한 줄 (아이콘 + 내용)
function InfoLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Group gap={8} wrap="nowrap" align="flex-start">
      {/* 아이콘 칸 높이를 글자 한 줄 높이와 같게 두고 가운데 정렬 (이메일이 두 줄이 돼도 첫 줄에 맞춤) */}
      <Box c="dimmed" style={{
        display: "flex", alignItems: "center", flex: "none",
        height: "calc(var(--mantine-font-size-sm) * var(--mantine-line-height-sm))",
      }}>{icon}</Box>
      {/* 글자 칸도 같은 글자 크기·줄 높이로 (기본 16px 줄 높이가 남아 24.8px로 커지면 아이콘이 위로 쏠림) */}
      <Box style={{ minWidth: 0, fontSize: "var(--mantine-font-size-sm)", lineHeight: "var(--mantine-line-height-sm)" }}>{children}</Box>
    </Group>
  );
}

// 수정·삭제 ⋯ 메뉴 (카드·한 줄 보기 공용)
function ContactMenu({ contact, onEdit, onDelete }: { contact: ContactDto; onEdit: () => void; onDelete: () => void }) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label={`${contact.name} 메뉴`}>⋯</ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={onEdit}>연락처 수정</Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" onClick={onDelete}>연락처 삭제</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

// 연락처 한 장 (명함 모양, 수정·삭제는 ⋯ 메뉴)
function ContactCard({ contact, onEdit, onDelete }: {
  contact: ContactDto;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const phones = [contact.phone, contact.phone2].filter((phone): phone is string => !!phone);
  return (
    <Paper
      withBorder
      radius="md"
      p="md"
      className="contact-card"
      // 최종 수정일을 카드 맨 아래에 붙이도록 세로로 채움 (같은 줄 카드끼리 높이가 같음)
      style={{ display: "flex", flexDirection: "column" }}
    >
      <Group justify="space-between" wrap="nowrap" align="flex-start" mb="sm">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
          {/* 고른 색 (없으면 연락처마다 정해진 자동 색) */}
          <Avatar radius="xl" variant="filled" color={contactColor(contact)}>{contact.name.slice(0, 1)}</Avatar>
          <div style={{ minWidth: 0 }}>
            <Text fw={600} truncate>{contact.name}</Text>
            <Text size="sm" c="dimmed" truncate>{contact.company || "업체 없음"}</Text>
          </div>
        </Group>
        <ContactMenu contact={contact} onEdit={onEdit} onDelete={onDelete} />
      </Group>
      <Stack gap={6}>
        {/* 이메일·전화번호는 눌러서 바로 메일·전화 */}
        {contact.email && (
          <InfoLine icon={<MailIcon />}>
            <Anchor size="sm" href={`mailto:${contact.email}`} draggable={false} style={{ wordBreak: "break-all" }}>{contact.email}</Anchor>
          </InfoLine>
        )}
        {phones.map((phone) => (
          <InfoLine key={phone} icon={<PhoneIcon />}>
            <Anchor size="sm" href={`tel:${phone}`} draggable={false} c="inherit">{phone}</Anchor>
          </InfoLine>
        ))}
        {!contact.email && phones.length === 0 && <Text size="sm" c="dimmed">연락처 정보 없음</Text>}
      </Stack>
      {(contact.project || contact.memo) && (
        <Stack gap={6} mt="sm" pt="sm" className="contact-card-notes">
          {contact.project && (
            <div>
              <Text size="xs" c="dimmed" fw={600}>관련 프로젝트</Text>
              <Text size="sm" style={{ whiteSpace: "pre-line", wordBreak: "break-word" }}>{contact.project}</Text>
            </div>
          )}
          {contact.memo && (
            <div>
              <Text size="xs" c="dimmed" fw={600}>메모</Text>
              <Text size="sm" c="dimmed" style={{ whiteSpace: "pre-line", wordBreak: "break-word" }}>{contact.memo}</Text>
            </div>
          )}
        </Stack>
      )}
      <Group justify="space-between" wrap="nowrap" gap="xs" mt="auto" pt="sm">
        <Text size="xs" c="dimmed" truncate title={contact.registrationTeam || undefined} style={{ minWidth: 0 }}>{contact.registrationTeam || "-"}</Text>
        <Text size="xs" c="dimmed" ta="right" style={{ flexShrink: 0 }}>최종 수정일 : {formatDate(contact.updatedAt)}</Text>
      </Group>
    </Paper>
  );
}

// 한 줄 보기 칸 안 글: 한 줄로 자르고 마우스를 올리면 전체 글 (여러 줄 메모·프로젝트는 띄어쓰기로 이어 붙임)
function Cell({ value }: { value: string | null }) {
  const text = value?.replace(/\s*\n\s*/g, " ").trim();
  if (!text) return <Text size="sm" c="dimmed">-</Text>;
  return <Text size="sm" truncate title={text}>{text}</Text>;
}

function LinkCell({ value, href }: { value: string | null; href: string }) {
  if (!value) return <Text size="sm" c="dimmed">-</Text>;
  return (
    <Text size="sm" truncate title={value}>
      <Anchor size="sm" href={href} draggable={false} c="inherit">{value}</Anchor>
    </Text>
  );
}

// 한 줄 보기: 카드 내용 전부를 연락처 입력 창 순서대로 한 줄에 (칸마다 한 줄로 자르고, 좁은 화면은 가로 스크롤)
function ContactTable({ contacts, onOpen, onEdit, onDelete }: {
  contacts: ContactDto[];
  // 줄을 누르면 전체 내용 보기 (메일·전화 링크와 메뉴는 그대로 동작)
  onOpen: (contact: ContactDto) => void;
  onEdit: (contact: ContactDto) => void;
  onDelete: (contact: ContactDto) => void;
}) {
  return (
    // 다크 글래스에서는 다른 목록처럼 공통 칸 재질로 감쌈 (라이트 모습은 그대로)
    <div className="glass-panel glass-frame glass-frame-pad">
      <Table.ScrollContainer minWidth={1250} type="native">
        <Table highlightOnHover withRowBorders={false} verticalSpacing={6} layout="fixed" className="contact-table"
          aria-label="외부 연락처 목록">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={170}>이름</Table.Th>
              <Table.Th w={120}>업체</Table.Th>
              <Table.Th w={200}>이메일</Table.Th>
              <Table.Th w={130}>전화번호 1</Table.Th>
              <Table.Th w={130}>전화번호 2</Table.Th>
              <Table.Th>관련 프로젝트</Table.Th>
              <Table.Th>메모</Table.Th>
              <Table.Th w={140}>등록팀</Table.Th>
              <Table.Th w={100}>최종 수정일</Table.Th>
              <Table.Th w={44}><VisuallyHidden>메뉴</VisuallyHidden></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {contacts.map((contact) => (
              <Table.Tr key={contact.id} className="contact-row" style={{ cursor: "pointer" }}
                onClick={(e) => { if (!(e.target as HTMLElement).closest("a, button")) onOpen(contact); }}>
                <Table.Td>
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                    <Avatar size={32} radius="xl" variant="filled" color={contactColor(contact)}>{contact.name.slice(0, 1)}</Avatar>
                    <Text size="sm" truncate title={contact.name}>{contact.name}</Text>
                  </Group>
                </Table.Td>
                <Table.Td><Cell value={contact.company} /></Table.Td>
                <Table.Td><LinkCell value={contact.email} href={`mailto:${contact.email}`} /></Table.Td>
                <Table.Td><LinkCell value={contact.phone} href={`tel:${contact.phone}`} /></Table.Td>
                <Table.Td><LinkCell value={contact.phone2} href={`tel:${contact.phone2}`} /></Table.Td>
                <Table.Td><Cell value={contact.project} /></Table.Td>
                <Table.Td><Cell value={contact.memo} /></Table.Td>
                <Table.Td><Cell value={contact.registrationTeam} /></Table.Td>
                <Table.Td><Text size="sm" c="dimmed">{formatDate(contact.updatedAt)}</Text></Table.Td>
                <Table.Td className="contact-row-menu">
                  <ContactMenu contact={contact} onEdit={() => onEdit(contact)} onDelete={() => onDelete(contact)} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </div>
  );
}

// 좁은 화면의 한 줄 보기: 연락처마다 촘촘한 세 줄 (넓은 한 줄 표의 내용을 좁은 폭에 맞춰 줄바꿈)
// 1) 이름 · 업체  2) 전화번호 1·2, 이메일 (눌러서 전화·메일)  3) 관련 프로젝트  4) 메모 (흐리게, 각각 한 줄)
function ContactCompactList({ contacts, onEdit, onDelete }: {
  contacts: ContactDto[];
  onEdit: (contact: ContactDto) => void;
  onDelete: (contact: ContactDto) => void;
}) {
  const oneLine = (value: string | null) => value?.replace(/\s*\n\s*/g, " ").trim() || null;
  return (
    <Paper withBorder radius="md" style={{ overflow: "hidden" }} aria-label="외부 연락처 목록" role="list">
      {contacts.map((contact, index) => {
        const phones = [contact.phone, contact.phone2].filter((phone): phone is string => !!phone);
        const project = oneLine(contact.project);
        const memo = oneLine(contact.memo);
        return (
          <Group key={contact.id} role="listitem" gap="sm" wrap="nowrap" align="flex-start" px="sm" py={10}
            style={{ borderTop: index > 0 ? "1px solid var(--mantine-color-default-border)" : undefined }}>
            <Avatar size={32} radius="xl" variant="filled" color={contactColor(contact)} mt={2}>{contact.name.slice(0, 1)}</Avatar>
            <Stack gap={3} style={{ flex: 1, minWidth: 0 }}>
              <Text size="sm" truncate>
                <Text span size="sm" fw={600}>{contact.name}</Text>
                <Text span size="sm" c="dimmed"> · {contact.company || "업체 없음"}</Text>
              </Text>
              {(phones.length > 0 || contact.email) && (
                <Group gap={4} style={{ minWidth: 0, columnGap: 12 }}>
                  {phones.map((phone) => (
                    <Group key={phone} gap={4} wrap="nowrap" c="dimmed">
                      <PhoneIcon />
                      <Anchor size="sm" href={`tel:${phone}`} draggable={false} c="inherit" style={{ color: "var(--mantine-color-text)" }}>{phone}</Anchor>
                    </Group>
                  ))}
                  {contact.email && (
                    <Group gap={4} wrap="nowrap" c="dimmed" style={{ minWidth: 0 }}>
                      <MailIcon />
                      <Anchor size="sm" href={`mailto:${contact.email}`} draggable={false} truncate>{contact.email}</Anchor>
                    </Group>
                  )}
                </Group>
              )}
              {/* 관련 프로젝트와 메모는 각각 한 줄 (카드처럼 프로젝트는 보통 글자색, 메모는 흐리게) */}
              {project && <Text size="xs" truncate title={project}>{project}</Text>}
              {memo && <Text size="xs" c="dimmed" truncate title={memo}>{memo}</Text>}
              <Text size="xs" c="dimmed">등록팀 : {contact.registrationTeam || "-"}</Text>
            </Stack>
            <ContactMenu contact={contact} onEdit={() => onEdit(contact)} onDelete={() => onDelete(contact)} />
          </Group>
        );
      })}
    </Paper>
  );
}

// 카드 보기·한 줄 보기 (고른 보기는 이 브라우저에 기억)
type ContactView = "card" | "list";
const VIEW_STORAGE_KEY = "contacts-view";

function readView(): ContactView {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === "list" ? "list" : "card";
  } catch {
    return "card";
  }
}

function saveView(view: ContactView): void {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // 저장소를 못 쓰는 환경이면 이번 화면에서만 유지
  }
}

// 외부 연락처: 회사 밖 업체 담당자를 명함 카드 또는 한 줄 목록으로 (팀원 모두가 같이 보고 고침)
export function ContactsPage() {
  const queryClient = useQueryClient();
  // 화면 진입 필수 데이터: 연락처 목록 (받기 전 공통 로딩 표시, layout/PageGate)
  const contactsQuery = useQuery({ queryKey: CONTACTS_KEY, queryFn: listContacts });
  const { data: contacts = [], error } = contactsQuery;
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ editing: ContactDto | null } | null>(null);
  const [deleting, setDeleting] = useState<ContactDto | null>(null);
  // 한 줄 보기에서 누른 연락처 (전체 내용 창)
  const [viewing, setViewing] = useState<ContactDto | null>(null);
  // 창이 닫히는 동안에도 수정 중이던 연락처·삭제할 이름을 그대로 보임
  const shownDialog = useLastValue(dialog);
  const shownDeleting = useLastValue(deleting);
  // 처음에는 이름 가나다순
  const [sort, setSort] = useState<SortState>({ key: "name", direction: "asc" });
  const [view, setView] = useState<ContactView>(readView);
  const changeView = (next: ContactView) => {
    setView(next);
    saveView(next);
  };
  // 좁은 화면(sm 미만)의 한 줄 보기는 넓은 표 대신 짧은 목록 (ContactCompactList)
  const mobile = useMediaQuery("(max-width: 47.99em)") ?? false;
  const searching = query.trim().length > 0;
  const visible = sortContacts(contacts.filter((c) => matches(c, query)), sort);
  const sortButton = (key: SortKey, label: string) => (
    <SortButton label={label} direction={sort.key === key ? sort.direction : null} onClick={() => setSort(nextSort(sort, key))} />
  );

  const remove = useMutation({
    mutationFn: (id: number) => deleteContact(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CONTACTS_KEY });
      setDeleting(null);
    },
  });

  return (
    <PageGate queries={[contactsQuery]} errorMessage="외부 연락처를 불러오지 못했습니다.">
    <Stack maw={PAGE_MAX_WIDTH} gap="sm">
      <PageHeader>
        <Group gap="xs">
          <PageTitle>외부 연락처</PageTitle>
          <Text size="sm" c="dimmed">{contacts.length}명</Text>
        </Group>
        <Button onClick={() => setDialog({ editing: null })}>연락처 추가</Button>
      </PageHeader>
      {/* 넓은 화면: 검색·정렬 | 보기 전환, 좁은 화면: 검색 아래 줄에 정렬 | 보기 전환 */}
      <Group gap="lg" justify="space-between">
        {mobile && (
          <TextInput placeholder="이름, 업체, 이메일, 전화번호, 프로젝트, 메모, 등록팀 검색" value={query} w="100%"
            onChange={(e) => setQuery(e.currentTarget.value)} aria-label="연락처 검색" />
        )}
        <Group gap="lg">
          {!mobile && (
            <TextInput placeholder="이름, 업체, 이메일, 전화번호, 프로젝트, 메모, 등록팀 검색" value={query} w={400}
              onChange={(e) => setQuery(e.currentTarget.value)} aria-label="연락처 검색" />
          )}
          <Group gap="md">
            {sortButton("name", "이름")}
            {sortButton("company", "업체")}
            {sortButton("project", "관련 프로젝트")}
          </Group>
        </Group>
        {/* 명함 카드 또는 구글 주소록처럼 한 줄씩 */}
        <SegmentedControl size="xs" value={view} onChange={(value) => changeView(value as ContactView)} aria-label="보기 방식"
          data={[{ value: "card", label: "카드" }, { value: "list", label: "한 줄" }]} />
      </Group>
      {error && <Alert color="red">외부 연락처를 불러오지 못했습니다.</Alert>}
      {visible.length === 0 ? (
        <Paper withBorder radius="md" p="xl">
          <Text size="sm" c="dimmed" ta="center">{searching ? "검색 결과가 없습니다." : "등록된 연락처가 없습니다."}</Text>
        </Paper>
      ) : view === "list" ? (
        mobile
          ? <ContactCompactList contacts={visible} onEdit={(contact) => setDialog({ editing: contact })} onDelete={setDeleting} />
          : <ContactTable contacts={visible} onOpen={setViewing} onEdit={(contact) => setDialog({ editing: contact })} onDelete={setDeleting} />
      ) : (
        // 화면 폭에 맞춰 1~4장씩, 카드 높이는 같은 줄에서 맞춤
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 4 }} spacing="md" verticalSpacing="md">
          {visible.map((contact) => (
            <ContactCard key={contact.id} contact={contact}
              onEdit={() => setDialog({ editing: contact })} onDelete={() => setDeleting(contact)} />
          ))}
        </SimpleGrid>
      )}

      <ContactDetailDialog contact={viewing} onClose={() => setViewing(null)}
        onEdit={(contact) => { setViewing(null); setDialog({ editing: contact }); }} />
      <ContactDialog opened={dialog !== null} editing={shownDialog?.editing ?? null} onClose={() => setDialog(null)} />

      {/* 삭제 확인 (링크 삭제 확인 창과 같은 모양) */}
      <Modal opened={deleting !== null} onClose={() => { setDeleting(null); remove.reset(); }} title="연락처 삭제" centered>
        <Stack>
          <Text size="sm">"{shownDeleting?.name}" 연락처를 삭제하시겠습니까? 팀원 모두의 목록에서 사라지며 되돌릴 수 없습니다.</Text>
          {remove.error && <Alert color="red">연락처를 삭제하지 못했습니다.</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => { setDeleting(null); remove.reset(); }}>취소</Button>
            <Button color="red" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)} data-autofocus>삭제</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
    </PageGate>
  );
}
