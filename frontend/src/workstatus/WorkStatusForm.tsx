import { useState } from "react";
import { Alert, Button, Group, Input, Modal, Select, Stack, Text, TextInput, UnstyledButton } from "@mantine/core";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { listMembers } from "../api/members";
import { createWorkStatus, deleteWorkStatus, updateWorkStatus } from "../api/workStatuses";
import type { HalfDayPeriod, WorkStatusDto, WorkStatusRequest, WorkStatusType } from "../api/workStatuses";
import { TYPE_COLORS, TYPE_LABELS, TYPE_ORDER, chipBarColor } from "./types";
import { leaveChain } from "./leaveChain";
import { DEFAULT_END_TIME, DEFAULT_START_TIME, buildTimeOptions } from "./timeOptions";
import { workStatusMonthQuery } from "./monthQueries";
import { AnnualLeaveBalancePanel } from "./AnnualLeaveBalancePanel";
import { formatDateTime } from "../documents/format";
import { DateField } from "../layout/DateField";

// 종류별 입력 규칙 (백엔드 WorkStatusValidator와 동일)
const RANGE_TYPES: WorkStatusType[] = ["LEAVE", "OFFICIAL_LEAVE", "BUSINESS_TRIP", "OTHER"];
const TIME_TYPES: WorkStatusType[] = ["OUTSIDE_WORK", "OTHER"];
const PLACE_TYPES: WorkStatusType[] = ["BUSINESS_TRIP", "OUTSIDE_WORK"];

export interface WorkStatusFormProps {
  opened: boolean;
  onClose: () => void;
  // 수정 대상 (없으면 신규 등록)
  editing: WorkStatusDto | null;
  // 신규 등록 시 기본 날짜, 수정 시 누른 날짜
  defaultDate: string;
  currentUserId: number | null;
  // 관리자·개발자만 다른 팀원 근무 상황 등록 (팀원은 본인만)
  canManageOthers: boolean;
}

// 수정 중인 항목 앞뒤 달 (이어진 연차가 달을 넘어가도 찾도록)
function monthsAround(item: WorkStatusDto | null): { year: number; month: number }[] {
  if (!item) return [];
  const keys = new Set<string>();
  for (const date of [item.startDate, item.endDate]) {
    const [y, m] = date.split("-").map(Number);
    for (const offset of [-1, 0, 1]) {
      const d = new Date(Date.UTC(y, m - 1 + offset, 1));
      keys.add(`${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`);
    }
  }
  return [...keys].map((key) => {
    const [year, month] = key.split("-").map(Number);
    return { year, month };
  });
}

function toTimeInput(value: string | null): string {
  return value ? value.slice(0, 5) : "";
}

export function WorkStatusForm(props: WorkStatusFormProps) {
  // 열릴 때마다 초기값을 새로 잡도록 key로 내부 폼을 재생성
  return (
    <Modal opened={props.opened} onClose={props.onClose} title={props.editing ? "근무 상황 수정" : "근무 상황 등록"} size={740} centered>
      {props.opened && <FormBody key={props.editing?.id ?? `new-${props.defaultDate}`} {...props} />}
    </Modal>
  );
}

function FormBody({ onClose, editing, defaultDate, currentUserId, canManageOthers }: WorkStatusFormProps) {
  const queryClient = useQueryClient();
  const { data: members = [] } = useQuery({ queryKey: ["members", false], queryFn: () => listMembers(false) });

  const [memberId, setMemberId] = useState<string | null>(
    editing ? String(editing.memberId) : currentUserId !== null ? String(currentUserId) : null,
  );
  const [type, setType] = useState<WorkStatusType | null>(editing?.type ?? null);
  const [startDate, setStartDate] = useState(editing?.startDate ?? defaultDate);
  const [endDate, setEndDate] = useState(editing?.endDate ?? defaultDate);
  const [halfDayPeriod, setHalfDayPeriod] = useState<HalfDayPeriod>(editing?.halfDayPeriod ?? "AM");
  // 공가: 종일(기간) 또는 오전/오후 반나절
  const [teamPart, setTeamPart] = useState<"DAY" | HalfDayPeriod>(
    editing?.type === "OFFICIAL_LEAVE" && editing.halfDayPeriod ? editing.halfDayPeriod : "DAY",
  );
  // 신규 등록은 기본 근무 시간(09:00~18:00)으로 시작
  const [startTime, setStartTime] = useState(editing ? toTimeInput(editing.startTime) : DEFAULT_START_TIME);
  const [endTime, setEndTime] = useState(editing ? toTimeInput(editing.endTime) : DEFAULT_END_TIME);
  const [startTimeOptions] = useState(() => buildTimeOptions(editing ? toTimeInput(editing.startTime) : undefined));
  const [endTimeOptions] = useState(() => buildTimeOptions(editing ? toTimeInput(editing.endTime) : undefined));
  const [place, setPlace] = useState(editing?.place ?? "");
  const [content, setContent] = useState(editing?.content ?? "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 여러 날짜 항목을 하루짜리 종류로 바꾸면 누른 날짜만 바꿈 (나머지 날짜는 서버에서 원래대로 남김)
  const changeType = (next: WorkStatusType) => {
    setType(next);
    if (editing && editing.startDate !== editing.endDate && !RANGE_TYPES.includes(next)
      && defaultDate >= editing.startDate && defaultDate <= editing.endDate) {
      setStartDate(defaultDate);
      setEndDate(defaultDate);
    }
  };

  const isRange = type === null || (RANGE_TYPES.includes(type) && !(type === "OFFICIAL_LEAVE" && teamPart !== "DAY"));
  const showTimes = type !== null && TIME_TYPES.includes(type);
  const showPlace = type !== null && PLACE_TYPES.includes(type);
  const effectiveEndDate = isRange ? endDate : startDate;
  const leaveYear = Number(startDate.slice(0, 4));
  const next = type === null ? null : { type, startDate, endDate: effectiveEndDate };
  // 저장하면 사라지는 기존 등록 건: 여러 날짜 항목의 하루만 다른 종류로 바꾸면 그 하루만 (WorkStatusService.keepOtherDays)
  const splitsDay = editing !== null && type !== null && type !== editing.type && editing.startDate < editing.endDate
    && startDate === effectiveEndDate && startDate >= editing.startDate && startDate <= editing.endDate;
  const replaced = editing?.memberId !== Number(memberId) ? null
    : splitsDay ? { type: editing.type, startDate, endDate: startDate } : editing;

  const onDone = () => {
    queryClient.invalidateQueries({ queryKey: ["workStatuses"] });
    queryClient.invalidateQueries({ queryKey: ["annualLeaves"] });
    onClose();
  };
  const onError = (e: Error) => setErrorMessage(e.message);

  const save = useMutation({
    mutationFn: (body: WorkStatusRequest) => (editing ? updateWorkStatus(editing.id, body) : createWorkStatus(body)),
    onSuccess: onDone,
    onError,
  });
  // 따로 등록했지만 날짜가 이어지는 같은 팀원의 연차 (삭제할 때 함께 지울지 고름)
  const monthQueries = useQueries({
    queries: monthsAround(editing).map(({ year, month }) => workStatusMonthQuery(year, month)),
  });
  const chain = editing ? leaveChain(editing, monthQueries.flatMap((q) => q.data ?? [])) : [];
  const remove = useMutation({
    mutationFn: async (ids: number[]) => {
      for (const id of ids) await deleteWorkStatus(id);
    },
    onSuccess: onDone,
    onError,
  });

  const submit = () => {
    if (!memberId || !type || !startDate) return;
    setErrorMessage(null);
    // 종류에서 쓰지 않는 입력은 null로 전송
    save.mutate({
      memberId: Number(memberId),
      type,
      startDate,
      endDate: effectiveEndDate,
      halfDayPeriod: type === "HALF_DAY" || type === "QUARTER_DAY" ? halfDayPeriod
        : type === "OFFICIAL_LEAVE" && teamPart !== "DAY" ? teamPart : null,
      startTime: showTimes && startTime ? startTime : null,
      endTime: showTimes && endTime ? endTime : null,
      place: showPlace ? place.trim() || null : null,
      content: type === "OTHER" || type === "OFFICIAL_LEAVE" ? content.trim() || null : null,
    });
  };

  const fields = (
    <Stack className="ws-form">
      <Select
        label="대상자"
        data={members.map((m) => ({ value: String(m.id), label: m.name }))}
        value={memberId}
        onChange={setMemberId}
        allowDeselect={false}
        // 일반 팀원은 본인으로 고정
        disabled={!canManageOthers}
        description={canManageOthers ? undefined : "다른 팀원의 근무 상황은 관리자만 등록할 수 있습니다."}
      />
      <div>
        <Input.Label required>종류</Input.Label>
        {/* 종류 7개를 한 줄에 같은 폭으로: 보기 전환과 같은 가라앉은 막대 안에서 고른 칸만 떠 있고,
            종류색은 근무 상황표 한 줄과 같은 짧은 세로 막대로만 표시 */}
        <div className="ws-type-picker" role="group" aria-label="종류">
          {TYPE_ORDER.map((t) => (
            <UnstyledButton key={t} className="ws-type-option" data-active={type === t || undefined}
              aria-pressed={type === t} onClick={() => changeType(t)}>
              <span aria-hidden className="ws-label-bar" style={{ background: chipBarColor(TYPE_COLORS[t]) }} />
              {/* data-text: 고른 칸 굵은 글자 폭을 미리 잡아 고를 때 칸 폭이 흔들리지 않게 */}
              <span className="ws-type-text" data-text={TYPE_LABELS[t]}>{TYPE_LABELS[t]}</span>
            </UnstyledButton>
          ))}
        </div>
      </div>
      <Group grow>
        <DateField
          label={isRange ? "시작일" : "날짜"}
          value={startDate}
          onChange={(value) => {
            if (!value) return;
            setStartDate(value);
            if (!isRange || endDate < value) setEndDate(value);
          }}
        />
        {isRange && (
          <DateField label="종료일" value={endDate} minDate={startDate} onChange={(value) => value && setEndDate(value)} />
        )}
      </Group>
      {(type === "HALF_DAY" || type === "QUARTER_DAY") && (
        <Select
          label="오전/오후"
          data={[{ value: "AM", label: "오전" }, { value: "PM", label: "오후" }]}
          value={halfDayPeriod}
          onChange={(v) => v && setHalfDayPeriod(v as HalfDayPeriod)}
          allowDeselect={false}
        />
      )}
      {type === "OFFICIAL_LEAVE" && (
        <Select
          label="구분"
          description="예비군·민방위·경조 등 연차에서 빼지 않는 휴가입니다. 연차 표에는 0으로 표시됩니다."
          data={[{ value: "DAY", label: "종일" }, { value: "AM", label: "오전" }, { value: "PM", label: "오후" }]}
          value={teamPart}
          onChange={(v) => {
            if (!v) return;
            setTeamPart(v as "DAY" | HalfDayPeriod);
            if (v === "DAY") return;
            // 여러 날짜 항목을 공가 반나절로 바꾸면 누른 날짜만 바꿈
            const day = editing && editing.startDate !== editing.endDate
              && defaultDate >= editing.startDate && defaultDate <= editing.endDate ? defaultDate : startDate;
            setStartDate(day);
            setEndDate(day);
          }}
          allowDeselect={false}
        />
      )}
      {showTimes && (
        <Group grow>
          <Select
            label="시작 시간"
            data={startTimeOptions}
            value={startTime || null}
            onChange={(v) => setStartTime(v ?? "")}
            searchable
            clearable={type === "OTHER"}
            maxDropdownHeight={240}
          />
          <Select
            label="종료 시간"
            data={endTimeOptions}
            value={endTime || null}
            onChange={(v) => setEndTime(v ?? "")}
            searchable
            clearable={type === "OTHER"}
            maxDropdownHeight={240}
          />
        </Group>
      )}
      {showPlace && <TextInput label="장소" value={place} maxLength={100} onChange={(e) => setPlace(e.currentTarget.value)} />}
      {/* 내용: 기타는 필수, 공가는 선택(사유) — 등록 창 맨 아래 */}
      {type === "OTHER" && <TextInput label="내용" value={content} maxLength={100} onChange={(e) => setContent(e.currentTarget.value)} />}
      {type === "OFFICIAL_LEAVE" && (
        <TextInput label="내용" placeholder="예: 예비군, 민방위 (선택)" value={content} maxLength={100}
          onChange={(e) => setContent(e.currentTarget.value)} />
      )}
      {errorMessage && <Alert color="red">{errorMessage}</Alert>}
    </Stack>
  );

  return (
    <Stack>
      <div className="ws-form-layout">
        {fields}
        <Stack gap={12} miw={0}>
          <AnnualLeaveBalancePanel
            year={leaveYear}
            memberId={memberId}
            replaced={replaced}
            next={next}
          />
          {editing && (
            <Stack gap={4} px={12}>
              <Group justify="space-between" gap={8}>
                <Text size="xs" c="dimmed">등록일</Text>
                <Text size="xs">{formatDateTime(editing.createdAt)}</Text>
              </Group>
              <Group justify="space-between" gap={8}>
                <Text size="xs" c="dimmed">최종 수정일</Text>
                <Text size="xs">{formatDateTime(editing.updatedAt)}</Text>
              </Group>
            </Stack>
          )}
        </Stack>
      </div>
      {/* 삭제는 되돌릴 수 없으므로 한 번 더 확인 (연락처·양식 삭제 확인 창과 같은 모양, 등록 창 위에 겹쳐 열림) */}
      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="근무 상황 삭제" centered>
        <Stack>
          <Text size="sm">
            해당 근무 상황을 삭제하시겠습니까?
            {chain.length > 1 && ` ${chain[0].startDate} ~ ${chain[chain.length - 1].endDate}에 이어진 연차 ${chain.length}건을 함께 삭제할 수 있습니다.`}
          </Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setConfirmDelete(false)}>취소</Button>
            {chain.length > 1 && (
              <Button variant="default" className="danger-button" loading={remove.isPending} onClick={() => remove.mutate([editing!.id])}>이 연차만 삭제</Button>
            )}
            {/* 삭제 버튼은 수정 창의 삭제 버튼과 같은 빨간 테두리·글자 모양 */}
            <Button variant="default" className="danger-button" loading={remove.isPending} data-autofocus
              onClick={() => remove.mutate(chain.length > 1 ? chain.map((i) => i.id) : [editing!.id])}>
              {chain.length > 1 ? `${chain.length}건 모두 삭제` : "삭제"}
            </Button>
          </Group>
        </Stack>
      </Modal>
      {/* 삭제는 취소·저장처럼 테두리가 있는 버튼 (주 동작이 아니라 빨간 테두리·글자만) */}
      <Group justify="space-between">
        {editing ? (
          <Button variant="default" className="danger-button" disabled={confirmDelete} onClick={() => setConfirmDelete(true)}>삭제</Button>
        ) : <span />}
        <Group>
          <Button variant="default" onClick={onClose}>취소</Button>
          <Button loading={save.isPending} disabled={!memberId || !startDate || !type} onClick={submit}>
            {editing ? "저장" : "등록"}
          </Button>
        </Group>
      </Group>
    </Stack>
  );
}
