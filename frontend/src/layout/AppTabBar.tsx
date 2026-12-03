import { useEffect, useRef, useState } from "react";
import type { DragEvent, ReactElement } from "react";
import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { getDocument } from "../api/documents";
import { listSpaces } from "../api/spaces";
import { PageIcon } from "../documents/PageIconView";
import {
  activateTab, closeAllTabs, closeOtherTabs, closeTab, closeTabsToRight, MAX_TABS, moveTab, openTab, parseTabs, syncActivePath, TABS_STORAGE_KEY, tabTarget,
} from "./appTabs";
import type { AppTab, AppTabsState } from "./appTabs";
import {
  ActivityIcon, ArchiveIcon, CalendarIcon, ClipboardIcon, ContactBookIcon, HomeIcon, StarIcon, TrashIcon, UserCogIcon, UsersIcon,
} from "./SidebarIcons";

// 메뉴 화면 탭 아이콘 (사이드바 메뉴와 같은 아이콘)
const MENU_ICONS: Record<string, () => ReactElement> = {
  "/main": HomeIcon,
  "/work-status": CalendarIcon,
  "/team": UsersIcon,
  "/contacts": ContactBookIcon,
  "/forms": ArchiveIcon,
  "/monitoring": ActivityIcon,
  "/weekly-report": ClipboardIcon,
  "/weekly-report/write": ClipboardIcon,
  "/members": UserCogIcon,
  "/favorites": StarIcon,
  "/trash": TrashIcon,
};

// 끄는 탭을 다른 끌기(본문 블록·사이드바)와 구분하는 데이터 종류
const DRAG_TYPE = "application/x-portal-tab";

function readStored(): string | null {
  try {
    return window.localStorage.getItem(TABS_STORAGE_KEY);
  } catch {
    return null;
  }
}

// 탭 이름 글자: 탭 폭보다 길어 "…"로 잘렸을 때만 마우스를 올리면 전체 이름을 툴팁으로 보여 줌
// (잘렸는지는 마우스를 올린 순간 재서 정하므로 툴팁 열림을 직접 제어)
function TabLabel({ text }: { text: string }) {
  const [opened, setOpened] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return (
    <Tooltip label={text} opened={opened} position="bottom" withArrow>
      <span className="app-tab-title"
        onMouseEnter={(event) => {
          const el = event.currentTarget;
          if (el.scrollWidth <= el.clientWidth) return;
          clear();
          timer.current = setTimeout(() => setOpened(true), 400);
        }}
        onMouseLeave={() => {
          clear();
          setOpened(false);
        }}>
        {text}
      </span>
    </Tooltip>
  );
}

// 탭 이름: 메뉴 화면은 정해진 이름, 페이지·프로젝트는 이미 불러온 제목을 같이 씀 (같은 조회 키라 추가 요청이 거의 없음)
function TabTitle({ path }: { path: string }) {
  const target = tabTarget(path);
  const documentId = target.kind === "document" ? target.id : null;
  const { data: doc, isError } = useQuery({
    queryKey: ["document", documentId],
    queryFn: () => getDocument(documentId as number),
    enabled: documentId !== null,
    staleTime: 60_000,
    retry: false,
  });
  const { data: spaces } = useQuery({ queryKey: ["spaces"], queryFn: listSpaces, enabled: target.kind === "space" });
  if (target.kind === "menu") {
    const Icon = MENU_ICONS[path.split(/[?#]/)[0]];
    return (
      <>
        {Icon && <span className="app-tab-icon"><Icon /></span>}
        <TabLabel text={target.title} />
      </>
    );
  }
  if (target.kind === "document") {
    const title = isError ? "열 수 없는 페이지" : doc ? (doc.title || "제목 없음") : "불러오는 중";
    return (
      <>
        <span className="app-tab-icon">
          <PageIcon icon={doc?.icon} project={doc?.home} fallback={doc?.kind === "FILE" ? "file" : undefined} />
        </span>
        <TabLabel text={title} />
      </>
    );
  }
  if (target.kind === "space") {
    const space = spaces?.find((s) => s.id === target.id);
    return (
      <>
        <span className="app-tab-icon"><PageIcon icon={space?.icon} project /></span>
        <TabLabel text={space?.name ?? "프로젝트"} />
      </>
    );
  }
  return <TabLabel text="페이지" />;
}

// 노션 데스크톱 앱처럼 위쪽 줄 아래에 탭 막대: 탭을 눌러 오가고, × 또는 가운데 클릭으로 닫고, + 로 새 탭, 끌어서 순서 변경
export function AppTabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const current = location.pathname + location.search;
  const [stored, setState] = useState<AppTabsState>(() => parseTabs(readStored(), current));
  // 탭을 바꿔 옮겨 가는 동안 떠나는 화면 주소 (아직 이 주소면 새 탭에 이전 화면 주소를 덮어쓰지 않게)
  const [leaving, setLeaving] = useState<string | null>(null);
  if (leaving !== null && leaving !== current) setLeaving(null);
  // 지금 탭 안에서 화면을 옮기면 그 탭 주소가 지금 주소 (그릴 때 바로 계산)
  const state = leaving === current ? stored : syncActivePath(stored, current);
  // 끌고 있는 탭과 세로선을 그을 자리 (0 = 맨 앞, tabs.length = 맨 뒤)
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  // 탭을 오른쪽 클릭한 자리에 여는 닫기 메뉴 (브라우저 탭처럼 한 번에 닫기)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 저장소를 못 쓰면 이번 화면에서만 탭 유지
    }
  }, [state]);

  // 지금 탭이 탭 막대 밖에 있으면 보이는 곳으로 스크롤 (새 탭을 맨 끝에 열었을 때 등)
  useEffect(() => {
    document.querySelector<HTMLElement>(`.app-tab[data-tab-id="${state.activeId}"]`)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [state.activeId, state.tabs.length]);

  // 상태를 바꾸고, 지금 탭이 다른 주소면 그리로 이동
  const apply = (next: AppTabsState) => {
    setState(next);
    const active = next.tabs.find((tab) => tab.id === next.activeId);
    if (active && active.path !== current) {
      setLeaving(current);
      navigate(active.path);
    }
  };

  const dropAt = (event: DragEvent<HTMLElement>, index: number) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left + rect.width / 2 ? index : index + 1;
  };

  const endDrag = () => {
    setDragId(null);
    setDropIndex(null);
  };

  const renderTab = (tab: AppTab, index: number) => {
    const active = tab.id === state.activeId;
    return (
      <div key={tab.id} data-tab-id={tab.id} role="tab" aria-selected={active} tabIndex={0} className="app-tab"
        data-active={active || undefined} data-dragging={dragId === tab.id || undefined}
        data-drop-before={dropIndex === index || undefined}
        data-drop-after={(dropIndex === state.tabs.length && index === state.tabs.length - 1) || undefined}
        draggable
        onClick={() => apply(activateTab(state, tab.id))}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            apply(activateTab(state, tab.id));
          }
        }}
        // 가운데 버튼으로 누르면 닫음 (브라우저 탭과 같은 동작)
        onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
        onAuxClick={(event) => {
          if (event.button === 1) apply(closeTab(state, tab.id));
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ id: tab.id, x: event.clientX, y: event.clientY });
        }}
        onDragStart={(event) => {
          event.dataTransfer.clearData();
          event.dataTransfer.setData(DRAG_TYPE, tab.id);
          event.dataTransfer.effectAllowed = "move";
          setDragId(tab.id);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
          event.preventDefault();
          setDropIndex(dropAt(event, index));
        }}
        onDrop={(event) => {
          const id = event.dataTransfer.getData(DRAG_TYPE);
          if (!id) return;
          event.preventDefault();
          setState(moveTab(state, id, dropAt(event, index)));
          endDrag();
        }}
        onDragEnd={endDrag}>
        <TabTitle path={tab.path} />
        <button type="button" className="app-tab-close" aria-label="탭 닫기" tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            apply(closeTab(state, tab.id));
          }}>
          {/* 두 선이 픽셀 한가운데(7.5)에서 만나게 (픽셀 경계에서 만나면 가운데 가로줄이 비어 끊겨 보임) */}
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.5}
            strokeLinecap="round"><path d="M4.5 4.5l6 6M10.5 4.5l-6 6" /></svg>
        </button>
      </div>
    );
  };

  const full = state.tabs.length >= MAX_TABS;
  const menuIndex = menu ? state.tabs.findIndex((tab) => tab.id === menu.id) : -1;
  return (
    <div className="app-tab-bar">
      {/* 탭이 많으면 이 칸만 가로 스크롤 (새 탭 버튼은 오른쪽에 늘 보임) */}
      <div className="app-tab-list" role="tablist" aria-label="열린 탭"
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropIndex(null);
        }}>
        {state.tabs.map(renderTab)}
      </div>
      {/* 오른쪽 클릭 메뉴: 누른 자리에 보이지 않는 기준점을 두고 그 아래에 엶 */}
      <Menu opened={menu !== null && menuIndex >= 0} onChange={(opened) => { if (!opened) setMenu(null); }}
        position="bottom-start" offset={2} shadow="md" width={180} withinPortal>
        <Menu.Target>
          <div aria-hidden style={{ position: "fixed", left: menu?.x ?? 0, top: menu?.y ?? 0, width: 0, height: 0 }} />
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item onClick={() => menu && apply(closeTab(state, menu.id))}>이 탭 닫기</Menu.Item>
          <Menu.Item disabled={state.tabs.length < 2} onClick={() => menu && apply(closeOtherTabs(state, menu.id))}>
            다른 탭 모두 닫기
          </Menu.Item>
          <Menu.Item disabled={menuIndex === state.tabs.length - 1} onClick={() => menu && apply(closeTabsToRight(state, menu.id))}>
            오른쪽 탭 모두 닫기
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item color="red" onClick={() => apply(closeAllTabs())}>모든 탭 닫기</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <Tooltip label={full ? `탭은 ${MAX_TABS}개까지 열 수 있습니다` : "새 탭"} withArrow>
        <ActionIcon variant="subtle" color="gray" size="sm" aria-label="새 탭" disabled={full}
          onClick={() => apply(openTab(state))}>
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}
            strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </ActionIcon>
      </Tooltip>
    </div>
  );
}
