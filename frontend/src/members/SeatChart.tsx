import { useState } from "react";
import { ActionIcon, Alert, Button, FileButton, Group, Modal, Paper, Skeleton, Stack, Text, Title, Tooltip, UnstyledButton } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteSeatChart, getSeatChart, seatChartImageUrl, uploadSeatChart } from "../api/seatChart";
import { TrashIcon } from "../layout/SidebarIcons";

const SEAT_CHART_KEY = ["seatChart"];
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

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
        <Title order={5}>자리 배치도</Title>
        {/* 관리자 조작: 변경은 회색 테두리 버튼, 삭제는 휴지통과 같은 회색 아이콘(올리면 빨강, 빨간 버튼은 확인 창에만) */}
        {admin && (
          <Group gap={4}>
            <FileButton accept={ACCEPT} onChange={(file) => file && upload.mutate(file)}>
              {(props) => (
                <Button {...props} size="xs" variant="default" loading={upload.isPending}>
                  {src ? "이미지 변경" : "이미지 등록"}
                </Button>
              )}
            </FileButton>
            {src && (
              <Tooltip label="삭제" withArrow openDelay={300}>
                <ActionIcon className="trash-purge" variant="subtle" color="gray" size={30} aria-label="자리 배치도 삭제"
                  onClick={() => setConfirmDelete(true)}>
                  <TrashIcon />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        )}
      </Group>
      {error && <Alert color="red">자리 배치도를 불러오지 못했습니다.</Alert>}
      {upload.error && <Alert color="red">{upload.error.message}</Alert>}
      <Paper withBorder radius="md" p="sm">
        {/* 받기 전(캐시 없음)에는 "없습니다" 안내 대신 정적인 자리 표시 (받은 뒤 높이 차이는 공통 레이아웃 전환이 이어 줌) */}
        {!data && !error ? <Skeleton h={160} radius="sm" animate={false} aria-hidden /> : src ? (
          <UnstyledButton onClick={() => setZoomed(true)} aria-label="자리 배치도 크게 보기" style={{ display: "block", width: "100%", cursor: "zoom-in" }}>
            <img src={src} alt="자리 배치도" style={{ display: "block", maxWidth: "100%", height: "auto", margin: "0 auto" }} />
          </UnstyledButton>
        ) : (
          <Text size="sm" c="dimmed" ta="center" py="md">
            등록된 자리 배치도가 없습니다.
          </Text>
        )}
      </Paper>

      {/* 크게 보기: 원래 크기로, 창보다 크면 스크롤 */}
      <Modal opened={zoomed && !!src} onClose={() => setZoomed(false)} title="자리 배치도" size="auto" centered>
        {src && <img src={src} alt="자리 배치도" style={{ display: "block", maxWidth: "90vw", maxHeight: "80vh", objectFit: "contain" }} />}
      </Modal>

      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="자리 배치도를 삭제하시겠습니까?" size="sm" centered>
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
