import { useState } from "react";
import { SimpleGrid, Skeleton, Stack, Text } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listSpaces } from "../api/spaces";
import { sectionOf, SPACE_SECTIONS } from "../documents/spaceKind";
import type { SpaceDto } from "../api/spaces";
import { Panel } from "./Panel";
import { DEFAULT_PROJECT_COVER, GALLERY_LIMIT, projectPreview } from "./projectPreview";

// 카드 윗부분: 사이드바와 같은 프로젝트 아이콘을 가운데에, 아이콘이 없거나 그림을 불러오지 못하면 폴더 그림
function CardPreview({ space }: { space: SpaceDto }) {
  const preview = projectPreview(space);
  const [broken, setBroken] = useState(false);
  return (
    <div className="project-card-preview">
      {preview.kind === "emoji" ? (
        <span className="project-card-emoji" aria-hidden>{preview.emoji}</span>
      ) : (
        <img src={broken ? DEFAULT_PROJECT_COVER : preview.src} alt="" draggable={false} referrerPolicy="no-referrer"
          onError={() => setBroken(true)} />
      )}
    </div>
  );
}

// 칸 폭에 따른 한 줄 카드 수 (시안처럼 작은 카드: 2~7개)
const CARD_COLS = { base: 2, "420px": 3, "600px": 4, "780px": 5, "960px": 6, "1140px": 7 };

// 프로젝트 카드 한 줄 높이 (받기 전 자리 표시용, 카드 그림 칸 + 이름 줄)
const PROJECT_CARD_HEIGHT = 95;

// 메인 화면 프로젝트 패널 (사이드바처럼 내부·외부 프로젝트 칸을 나눠 칸마다 사이드바 순서 상위 10개)
export function ProjectGallery() {
  // 사이드바와 같은 조회 키라 순서·아이콘·이름이 같이 바뀜
  const { data: spaces = [], isPending } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces });
  // 받기 전에도 패널과 칸 제목은 그대로 그리고 카드 한 줄 높이만큼 자리 표시 (늦게 끼어들며 아래 패널을 밀지 않게)
  if (isPending) {
    return (
      <Panel title="프로젝트">
        <Stack gap="md">
          {SPACE_SECTIONS.map(({ value, label }) => (
            <section key={value} aria-label={label} aria-busy>
              <Text size="xs" c="dimmed" mb={8}>{label}</Text>
              {/* 실제 카드와 같은 칸 나눔으로 카드 모양 자리 표시 한 줄 (폭에 따라 넘치는 카드는 가림) */}
              <div style={{ height: PROJECT_CARD_HEIGHT, overflow: "hidden" }}>
                <SimpleGrid type="container" cols={CARD_COLS} spacing="xs">
                  {Array.from({ length: 7 }, (_, index) => <Skeleton key={index} h={PROJECT_CARD_HEIGHT} radius="var(--radius-md)" animate={false} />)}
                </SimpleGrid>
              </div>
            </section>
          ))}
        </Stack>
      </Panel>
    );
  }
  // 메인 화면에는 프로젝트만 (최상위 페이지는 사이드바에만)
  const projects = spaces.filter((space) => space.kind === "PROJECT");
  // 프로젝트가 없어도 칸은 남기고 비어 있다고 안내 (팀마다 프로젝트가 달라 없는 팀도 있음)
  return (
    <Panel title="프로젝트">
      <Stack gap="md">
        {SPACE_SECTIONS.map(({ value, label }) => {
          const inSection = projects.filter((space) => sectionOf(space) === value);
          return <ProjectCards key={value} title={label} projects={inSection} />;
        })}
      </Stack>
    </Panel>
  );
}

function ProjectCards({ title, projects }: { title: string; projects: SpaceDto[] }) {
  return (
    <section aria-label={title}>
      <Text size="xs" c="dimmed" mb={8}>{title}</Text>
      {projects.length === 0 && <Text size="sm" c="dimmed">프로젝트가 없습니다.</Text>}
      {/* 시안처럼 작은 카드: 칸 폭에 따라 한 줄 2~7개 */}
      <SimpleGrid type="container" cols={CARD_COLS} spacing="xs">
        {projects.slice(0, GALLERY_LIMIT).map((space) => (
          <Link key={space.id} to={`/spaces/${space.id}`} className="project-card" draggable={false}>
            <CardPreview space={space} />
            <div className="project-card-name">
              <Text size="13px" fw={500} truncate>{space.name}</Text>
            </div>
          </Link>
        ))}
      </SimpleGrid>
    </section>
  );
}
