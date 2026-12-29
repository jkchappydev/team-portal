import { useRef, useState } from "react";
import { Box, Collapse, Group, ScrollArea, Stack, Text } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { createSpace, listSpaces, moveSpace } from "../api/spaces";
import type { SpaceDto, SpaceKind, SpaceSection } from "../api/spaces";
import { moveToSection, sectionOf, SPACE_SECTIONS } from "../documents/spaceKind";
import { CreateSpaceModal } from "./CreateSpaceModal";
import type { MemberDto } from "../api/members";
import { focusTitleState } from "../documents/titleFocus";
import { SidebarMenuLink } from "./SidebarMenuLink";
import { SidebarAddButton } from "./SidebarAddButton";
import { SidebarSectionHeader, useSectionCollapsed } from "./SidebarSectionHeader";
import { SharedSpaceList } from "./SharedSpaceList";
import { useSharedSpaces } from "../documents/useSharedSpaces";
import { SidebarTeamSwitch } from "./SidebarTeamSwitch";
import { ActivityIcon, ArchiveIcon, FeedbackIcon, LaptopIcon, CalendarIcon, ClipboardIcon, ContactBookIcon, HomeIcon, ListChecksIcon, ShieldCheckIcon, StarIcon, TrashIcon, UserCogIcon, UsersIcon } from "./SidebarIcons";
import { SpaceList } from "./SpaceList";
import { LinkList } from "./LinkList";
import { markNewItem } from "./reorderAnimation";
import { useLastValue } from "./useLastValue";
import { useCurrentUser } from "../user/currentUser";
import { useActiveTeam } from "../useActiveTeam";
import { showsMonitoring, useViewedTeam } from "./teamMenus";
import { useNavSelection } from "../motion/useNavSelection";

interface Props {
  user: MemberDto | null;
}

export function Sidebar({ user }: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me } = useCurrentUser();
  const activeTeam = useActiveTeam();
  const viewedTeam = useViewedTeam();
  // 접어 둔 프로젝트 칸 (새로고침해도 유지)
  const [collapsedSections, setCollapsedSections] = useState<SpaceSection[]>(() =>
    SPACE_SECTIONS.map((s) => s.value).filter((v) => localStorage.getItem(`sidebar-collapsed:${v}`) === "1"));
  const toggleSection = (section: SpaceSection) => setCollapsedSections((prev) => {
    const collapsed = !prev.includes(section);
    if (collapsed) localStorage.setItem(`sidebar-collapsed:${section}`, "1");
    else localStorage.removeItem(`sidebar-collapsed:${section}`);
    return collapsed ? [...prev, section] : prev.filter((s) => s !== section);
  });
  const { data: spaces = [] } = useQuery({ queryKey: ["spaces", activeTeam, me?.team], queryFn: listSpaces, enabled: user !== null });
  // 다른 팀이 본인을 담당자로 지정한 프로젝트·페이지
  const { data: shared = [] } = useSharedSpaces(user !== null);
  const [sharedCollapsed, toggleShared] = useSectionCollapsed("SHARED");
  // 프로젝트·페이지 중 고르는 창을 연 칸 (내부/외부 프로젝트, 이름은 만든 뒤 열린 화면의 제목 칸에서 입력)
  const [creatingIn, setCreatingIn] = useState<SpaceSection | null>(null);
  // 창이 닫히는 동안에도 제목의 칸 이름을 유지
  const shownSection = useLastValue(creatingIn);
  // 이름 입력 창 없이 "제목 없음"으로 바로 만들고, 열린 화면의 제목 칸에서 이름을 입력
  const create = useMutation({
    mutationFn: ({ kind, section }: { kind: SpaceKind; section: SpaceSection }) => createSpace(undefined, undefined, kind, section),
    onSuccess: (space) => {
      setCreatingIn(null);
      markNewItem(`space-${space.id}`);
      queryClient.invalidateQueries({ queryKey: ["spaces"] });
      navigate(`/spaces/${space.id}`, space.homeDocumentId ? focusTitleState(space.homeDocumentId) : undefined);
    },
  });

  // 최상위 항목 순서·칸 변경: 화면 순서를 먼저 바꾸고 서버 반영 후 다시 조회 (실패 시 서버 순서로 복구)
  const reorder = useMutation({
    mutationFn: ({ id, index, section }: { id: number; index: number; section: SpaceSection }) => moveSpace(id, index, section),
    onMutate: ({ id, index, section }) => {
      const current = queryClient.getQueryData<SpaceDto[]>(["spaces"]) ?? [];
      queryClient.setQueryData(["spaces"], moveToSection(current, id, index, section));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["spaces"] }),
  });

  // 메뉴 선택 표시: 누르는 순간 새 메뉴가 선택으로 보이고, 선택 면은 각 메뉴 줄에서 나타나고 사라짐 (미끄러지는 이동 없음)
  const { pathname } = useLocation();
  const navRef = useRef<HTMLDivElement>(null);
  useNavSelection(navRef, ".mantine-NavLink-root:is([data-active], [aria-current=\"page\"])",
    `${pathname}|${spaces.length}|${shared.length}`, ".mantine-NavLink-root[href]:not([target=\"_blank\"])");

  return (
    <Stack h="100%" gap="xs" p="sm">
      {/* 즐겨찾기부터 휴지통까지 메뉴 전체를 한 스크롤로 (포털 이름·검색·내 정보는 상단 바)
          스크롤바 자리를 따로 비워 오른쪽 버튼·글자와 겹치지 않게 함 */}
      {/* 마우스가 사이드바를 벗어나면 스크롤바를 바로 숨김 (기본 1초 지연 제거)
          스크롤바는 사이드바 오른쪽 경계선에 붙이고(바깥 여백만큼 넓힘), 메뉴는 원래 자리에 둠 */}
      <ScrollArea style={{ flex: 1 }} mr="calc(var(--mantine-spacing-sm) * -1)" offsetScrollbars="y" scrollbarSize={8}
        scrollHideDelay={0} data-testid="sidebar-scroll">
        <Stack ref={navRef} gap={4} pr="sm" className="sidebar-nav">
          {/* 나만 보는 메뉴 묶음 (맨 위라 구분선 없이 머리글만, 검색은 상단 바) */}
          <Group mih={22}>
            <Text className="sidebar-group-label" span>개인</Text>
          </Group>
          <Stack gap={0}>
            <SidebarMenuLink to="/favorites" label="즐겨찾기" icon={<StarIcon />} />
            {/* 내가 쓴 주간 업무 목록 */}
            <SidebarMenuLink to="/my-work" label="나의 업무" icon={<ListChecksIcon />} />
          </Stack>
          {/* 부서 전체가 함께 쓰는 메뉴 묶음 (팀·관리 묶음 머리글과 같은 모양: 위 구분선 + 굵은 글씨) */}
          <Group justify="space-between" mt={8} pt={12} mih={22} className="sidebar-group-head">
            <Text className="sidebar-group-label" span>공통</Text>
          </Group>
          <Stack gap={0}>
            <SidebarMenuLink to="/main" label="메인" icon={<HomeIcon />} />
            <SidebarMenuLink to="/work-status" label="근무 상황표" icon={<CalendarIcon />} />
            {/* 부서원 목록은 누구나 보고 본인 정보만 수정, 부서원 관리는 관리자만 */}
            <SidebarMenuLink to="/team" label="부서원 목록" icon={<UsersIcon />} />
            {/* 회사 밖 업체 담당자 연락처 (팀 공용) */}
            <SidebarMenuLink to="/contacts" label="외부 연락처" icon={<ContactBookIcon />} />
            {/* 부서 공용 노트북 예약·반납 기록 */}
            <SidebarMenuLink to="/laptops" label="노트북 관리" icon={<LaptopIcon />} />
            {/* 팀이 함께 쓰는 양식·자료 파일 (올리기·미리보기·다운로드) */}
            <SidebarMenuLink to="/forms" label="공유 보관함" icon={<ArchiveIcon />} />
            {/* 포털 버그 신고·기능 건의 (누구나 등록, 처리 상태는 관리자가 기록) */}
            <SidebarMenuLink to="/feedback" label="버그 및 건의" icon={<FeedbackIcon />} />
          </Stack>
          {/* 여기부터 링크까지는 지금 보는 팀의 것 (팀을 바꾸면 이 묶음만 바뀜)
              팀 이름은 하위 머리글(내부 프로젝트 등)보다 진하게, 위에 구분선을 둬 묶음의 제목으로 보이게 함 */}
          {viewedTeam && (
            <>
              <Group mt={8} pt={12} mih={22} className="sidebar-group-head">
                {/* 다른 묶음(개인·공통·관리)처럼 범위 이름을 머리글로, 지금 보는 팀은 같은 줄에 이어서 */}
                <Text className="sidebar-group-label" span>팀 스페이스 · {viewedTeam}</Text>
              </Group>
              <Stack gap={0}>
                {/* 팀 주간 업무 작성·모아보기 (고른 팀의 팀원만) */}
                <SidebarMenuLink to="/weekly-report" label="주간 업무" icon={<ClipboardIcon />} />
                {/* 포털 서버 자원과 서버에서 도는 애플리케이션·DB 상태 (개발팀만) */}
                {showsMonitoring(viewedTeam) && <SidebarMenuLink to="/monitoring" label="모니터링" icon={<ActivityIcon />} />}
                {/* 팀 프로젝트에서 지운 항목 */}
                <SidebarMenuLink to="/trash" label="휴지통" icon={<TrashIcon />} />
              </Stack>
            </>
          )}
          {/* 내부 프로젝트·외부 프로젝트 칸 (각 칸에서 만들고, 칸 사이로 끌어 옮기면 구분이 바뀜) */}
          {SPACE_SECTIONS.map(({ value, label }) => (
            // 머리글과 목록을 한 덩어리로 (접힌 빈 목록이 칸 사이 간격을 한 번 더 만들지 않게)
            <Stack key={value} gap={0}>
              <SidebarSectionHeader label={label} collapsed={collapsedSections.includes(value)} onToggle={() => toggleSection(value)}
                action={<SidebarAddButton label={`${label} 새로 만들기`}
                  loading={create.isPending && create.variables?.section === value}
                  onClick={() => { create.reset(); setCreatingIn(value); }} />} />
              {/* 목록 위 간격은 접히는 부분 안에 둠 (접으면 간격도 같이 사라짐) */}
              <Collapse expanded={!collapsedSections.includes(value)} transitionDuration={180}>
                <Box pt={2}>
                  <SpaceList spaces={spaces.filter((space) => sectionOf(space) === value)}
                    onMove={(id, index) => reorder.mutate({ id, index, section: value })} />
                </Box>
              </Collapse>
            </Stack>
          ))}
          {/* 외부 프로젝트 아래: 다른 팀 프로젝트·페이지 중 본인이 담당자로 지정된 것 (소속 팀이 없어도 있으면 보임, 여기서 만들거나 끌어 옮기지 않음) */}
          {(viewedTeam || shared.length > 0) && (
            <Stack gap={0}>
              <SidebarSectionHeader label="공유된 프로젝트" collapsed={sharedCollapsed} onToggle={toggleShared} />
              <Collapse expanded={!sharedCollapsed} transitionDuration={180}>
                <Box pt={2}>
                  <SharedSpaceList items={shared} />
                </Box>
              </Collapse>
            </Stack>
          )}
          {/* 링크는 프로젝트 목록 바로 아래에 붙음 */}
          {/* 팀이 함께 쓰는 외부 주소 (새 탭으로 열림) */}
          {user && <LinkList />}
          {/* 팀이 정해지지 않은 사람은 휴지통만 따로 */}
          {!viewedTeam && <SidebarMenuLink to="/trash" label="휴지통" icon={<TrashIcon />} />}
          {/* 관리자만 보는 메뉴는 팀 묶음 밖으로 (구분선으로 팀 묶음과 나눔) */}
          {user?.admin && (
            <>
              <Group justify="space-between" mt={8} pt={12} mih={22} className="sidebar-group-head">
                <Text className="sidebar-group-label" span>관리 (관리자 전용)</Text>
              </Group>
              <Stack gap={0}>
                <SidebarMenuLink to="/members" label="부서 관리" icon={<UserCogIcon />} />
                {/* 접근 기록은 개발자에게만 보임 */}
                {user.developer && <SidebarMenuLink to="/access-logs" label="접근 기록" icon={<ShieldCheckIcon />} />}
                <SidebarTeamSwitch />
              </Stack>
            </>
          )}
        </Stack>
      </ScrollArea>
      <CreateSpaceModal opened={creatingIn !== null} pending={create.isPending} error={create.error ? "만들지 못했습니다." : null}
        title={`${SPACE_SECTIONS.find((section) => section.value === shownSection)?.label ?? ""}에 새로 만들기`}
        onClose={() => setCreatingIn(null)} onCreate={(kind) => creatingIn && create.mutate({ kind, section: creatingIn })} />
    </Stack>
  );
}
