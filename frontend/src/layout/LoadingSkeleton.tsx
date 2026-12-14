import { Box, Paper, Skeleton, Table } from "@mantine/core";

// 받기 전(캐시 없음) 자리 표시 공통: 빈 목록·"없습니다" 안내 대신 실제 내용과 비슷한 정적인 막대
// - 막대는 움직이지 않음(Skeleton animate=false, 줄·칸마다 애니메이션 없음)
// - 칸 안에서는 받기 시작하고 180ms 뒤에 나타나 빠른 응답은 자리 표시 없이 바로 내용 (index.css)
// - 내용으로 바뀌며 늘어나거나 줄어드는 높이는 공통 레이아웃 전환이 교차 전환·높이 펼침으로 이어 줌 (motion/panelMotion.ts)
// - 캐시가 있으면 isPending이 아니므로 자리 표시 없이 바로 내용
const WIDTHS = ["64%", "48%", "72%", "40%", "56%"];

function widthAt(index: number) {
  return WIDTHS[index % WIDTHS.length];
}

// 목록 줄 자리 표시 (줄 높이는 실제 목록 줄에 맞춤)
export function SkeletonRows({ rows = 5, rowHeight = 44, px = 16, divided = false }: {
  rows?: number;
  rowHeight?: number;
  px?: number;
  divided?: boolean;
}) {
  return (
    <Box aria-hidden>
      {Array.from({ length: rows }, (_, index) => (
        <Box key={index} px={px} style={{
          display: "flex", alignItems: "center", minHeight: rowHeight,
          borderTop: divided && index > 0 ? "1px solid var(--mantine-color-default-border)" : undefined,
        }}>
          <Skeleton h={10} w={widthAt(index)} radius="sm" animate={false} />
        </Box>
      ))}
    </Box>
  );
}

// 표 줄 자리 표시: 첫 칸은 짧은 막대, 나머지 칸은 하나로 묶은 막대 (Mantine Table 안에 그대로 넣음)
export function SkeletonTableRows({ rows = 5, columns }: { rows?: number; columns: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, index) => (
        <Table.Tr key={`skeleton-${index}`} aria-hidden>
          <Table.Td><Skeleton h={10} w={56} radius="sm" animate={false} /></Table.Td>
          {columns > 1 && (
            <Table.Td colSpan={columns - 1}><Skeleton h={10} w={widthAt(index)} radius="sm" animate={false} /></Table.Td>
          )}
        </Table.Tr>
      ))}
    </>
  );
}

// 카드 자리 표시: 테두리 있는 카드라 다크 글래스에서는 칸 재질·등장이 그대로 붙음 (카드 격자 안에 그대로 넣음)
export function SkeletonCards({ count = 3, height = 120, lines = 2 }: { count?: number; height?: number; lines?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <Paper key={`skeleton-${index}`} withBorder radius="md" p="md" mih={height} aria-hidden>
          <Skeleton h={12} w="50%" radius="sm" animate={false} mb={12} />
          {Array.from({ length: lines }, (_, line) => (
            <Skeleton key={line} h={10} w={widthAt(index + line + 1)} radius="sm" animate={false} mb={8} />
          ))}
        </Paper>
      ))}
    </>
  );
}
