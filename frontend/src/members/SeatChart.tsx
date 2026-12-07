import { useState } from "react";
import { Alert, Button, FileButton, Group, Modal, Paper, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteSeatChart, getSeatChart, seatChartImageUrl, uploadSeatChart } from "../api/seatChart";

const SEAT_CHART_KEY = ["seatChart"];
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

function formatStamp(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

// 부서원 목록의 자리 배치도: 누구나 보고 누르면 크게 보기, 자리가 바뀌면 관리자가 새 이미지로 바꿈
export function SeatChart({ admin }: { admin: boolean }) {
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: SEAT_CHART_KEY, queryFn: getSeatChart });
  const [zoomed, setZoomed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const upload = useMutation({
    mutationFn: uploadSeatChart,
    onSuccess: (chart) => client.setQueryData(SEAT_CHART_KEY, chart),
  });
  const remove = useMutation({
    mutationFn: deleteSeatChart,
    onSuccess: (chart) => {
      client.setQueryData(SEAT_CHART_KEY, chart);
      setConfirmDelete(false);
    },
  });
  const src = data?.exists && data.version != null ? seatChartImageUrl(data.version) : null;

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Group gap="xs">
          <Title order={5}>자리 배치도</Title>
          {data?.exists && data.updatedAt && (
            <Text size="xs" c="dimmed">{formatStamp(data.updatedAt)}{data.updatedByName ? ` · ${data.updatedByName}` : ""}</Text>
          )}
        </Group>
        {admin && (
          <Group gap="xs">
            <FileButton accept={ACCEPT} onChange={(file) => file && upload.mutate(file)}>
              {(props) => (
                <Button {...props} size="xs" variant="default" loading={upload.isPending}>
                  {src ? "이미지 바꾸기" : "이미지 올리기"}
                </Button>
              )}
            </FileButton>
            {src && <Button size="xs" variant="subtle" color="red" onClick={() => setConfirmDelete(true)}>삭제</Button>}
          </Group>
        )}
      </Group>
      {error && <Alert color="red">자리 배치도를 불러오지 못했습니다.</Alert>}
      {upload.error && <Alert color="red">{upload.error.message}</Alert>}
      <Paper withBorder radius="md" p="sm">
        {src ? (
          <UnstyledButton onClick={() => setZoomed(true)} aria-label="자리 배치도 크게 보기" style={{ display: "block", width: "100%", cursor: "zoom-in" }}>
            <img src={src} alt="자리 배치도" style={{ display: "block", maxWidth: "100%", height: "auto", margin: "0 auto" }} />
          </UnstyledButton>
        ) : (
          <Text size="sm" c="dimmed">
            {admin ? "아직 자리 배치도가 없습니다. 이미지 올리기로 추가할 수 있습니다." : "아직 자리 배치도가 없습니다."}
          </Text>
        )}
      </Paper>

      {/* 크게 보기: 원래 크기로, 창보다 크면 스크롤 */}
      <Modal opened={zoomed && !!src} onClose={() => setZoomed(false)} title="자리 배치도" size="auto" centered>
        {src && <img src={src} alt="자리 배치도" style={{ display: "block", maxWidth: "90vw", maxHeight: "80vh", objectFit: "contain" }} />}
      </Modal>

      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="자리 배치도를 삭제할까요?" size="sm" centered>
        <Text size="sm" mb="md">삭제하면 되돌릴 수 없습니다.</Text>
        {remove.error && <Alert color="red" mb="sm">{remove.error.message}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setConfirmDelete(false)}>취소</Button>
          <Button color="red" loading={remove.isPending} onClick={() => remove.mutate()}>삭제</Button>
        </Group>
      </Modal>
    </Stack>
  );
}
