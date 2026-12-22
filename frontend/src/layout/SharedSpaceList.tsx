import { Box, NavLink, Text, Tooltip } from "@mantine/core";
import { NavLink as RouterLink } from "react-router-dom";
import type { SharedItemDto } from "../api/spaces";
import { itemPath } from "../documents/itemPath";
import { PageIcon } from "../documents/PageIconView";

// 사이드바 공유된 프로젝트 목록: 다른 팀 프로젝트·페이지 중 이 팀 팀원이 담당자로 지정된 것 (끌어 옮기기·메뉴 없음, 마우스를 올리면 원래 팀과 위치)
export function SharedSpaceList({ items }: { items: SharedItemDto[] }) {
  if (items.length === 0) {
    return <Text size="xs" c="dimmed" px={8} py={4} data-testid="shared-list-empty">비어 있음</Text>;
  }
  return (
    <div data-testid="shared-list">
      {items.map((item) => {
        const title = item.title || "제목 없음";
        const where = item.home ? item.team : `${item.team} · ${item.space.name}`;
        return (
          <Tooltip key={item.documentId} label={`${where} / ${title}`} withArrow position="right" openDelay={400} multiline maw={320}>
          <NavLink
            component={RouterLink}
            to={item.home ? `/spaces/${item.space.id}` : itemPath(item.documentKind, item.documentId)}
            label={title}
            noWrap
            py={4}
            pl={6}
            leftSection={
              <Box className="tree-slot" w={22} h={22}>
                <span aria-hidden className="tree-slot-icon">
                  <PageIcon icon={item.icon} project={item.home && item.space.kind === "PROJECT"}
                    fallback={item.documentKind === "FILE" ? "file" : undefined} />
                </span>
              </Box>
            }
            styles={{ section: { marginInlineEnd: 6 } }}
          />
          </Tooltip>
        );
      })}
    </div>
  );
}
