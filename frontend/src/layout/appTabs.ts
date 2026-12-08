// 앱 안 탭 막대 상태 (노션 데스크톱 앱처럼 여러 화면을 탭으로 열어 두고 오감)
// 탭 목록은 이 브라우저에만 저장 (서버 요청·저장 없음)

export interface AppTab {
  id: string;
  // 탭이 보여 주는 화면 주소 (경로 + 검색어)
  path: string;
}

export interface AppTabsState {
  tabs: AppTab[];
  activeId: string;
}

export const TABS_STORAGE_KEY = "portal.tabs";
// 탭이 너무 많아지지 않게 둔 상한 (넘으면 새 탭을 열지 않고 지금 탭에서 엶)
export const MAX_TABS = 20;
const HOME_PATH = "/main";

let seq = 0;
export function newTabId(): string {
  seq += 1;
  return `${Date.now().toString(36)}-${seq}`;
}

export function initialTabs(path: string): AppTabsState {
  const id = newTabId();
  return { tabs: [{ id, path }], activeId: id };
}

// 저장된 값을 읽되 모양이 맞지 않으면 버리고 지금 주소 하나로 시작
export function parseTabs(raw: string | null, currentPath: string): AppTabsState {
  try {
    const value = raw ? (JSON.parse(raw) as unknown) : null;
    if (typeof value === "object" && value !== null) {
      const { tabs, activeId } = value as Record<string, unknown>;
      if (Array.isArray(tabs)) {
        const valid = tabs.filter((tab): tab is AppTab =>
          typeof tab === "object" && tab !== null
          && typeof (tab as AppTab).id === "string" && typeof (tab as AppTab).path === "string"
          && (tab as AppTab).path.startsWith("/"))
          .slice(0, MAX_TABS);
        if (valid.length > 0) {
          const active = valid.find((tab) => tab.id === activeId) ?? valid[0];
          // 주소를 직접 열었거나 새로고침했으면 지금 탭이 그 주소를 보여 줌
          return syncActivePath({ tabs: valid, activeId: active.id }, currentPath);
        }
      }
    }
  } catch {
    // 깨진 값은 무시
  }
  return initialTabs(currentPath);
}

// 지금 탭 안에서 화면을 옮기면 그 탭의 주소만 바뀜
export function syncActivePath(state: AppTabsState, path: string): AppTabsState {
  const active = state.tabs.find((tab) => tab.id === state.activeId);
  if (!active || active.path === path) return state;
  return { ...state, tabs: state.tabs.map((tab) => (tab.id === state.activeId ? { ...tab, path } : tab)) };
}

// 지금 탭 바로 오른쪽에 새 탭을 열고 그 탭으로 옮김 (상한이면 그대로)
export function openTab(state: AppTabsState, path: string = HOME_PATH): AppTabsState {
  if (state.tabs.length >= MAX_TABS) return state;
  const id = newTabId();
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId);
  const tabs = [...state.tabs];
  tabs.splice(index + 1, 0, { id, path });
  return { tabs, activeId: id };
}

export function activateTab(state: AppTabsState, id: string): AppTabsState {
  return state.tabs.some((tab) => tab.id === id) ? { ...state, activeId: id } : state;
}

// 탭을 닫음: 지금 탭이면 오른쪽(없으면 왼쪽) 탭으로 옮기고, 마지막 탭이면 메인 화면 탭 하나를 남김
export function closeTab(state: AppTabsState, id: string): AppTabsState {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  if (tabs.length === 0) return initialTabs(HOME_PATH);
  if (state.activeId !== id) return { ...state, tabs };
  return { tabs, activeId: tabs[Math.min(index, tabs.length - 1)].id };
}

// 이 탭만 남기고 모두 닫음 (남긴 탭으로 옮김)
export function closeOtherTabs(state: AppTabsState, id: string): AppTabsState {
  const tab = state.tabs.find((t) => t.id === id);
  if (!tab || state.tabs.length === 1) return state;
  return { tabs: [tab], activeId: tab.id };
}

// 이 탭 오른쪽 탭을 모두 닫음 (지금 탭이 닫히면 이 탭으로 옮김)
export function closeTabsToRight(state: AppTabsState, id: string): AppTabsState {
  const index = state.tabs.findIndex((t) => t.id === id);
  if (index < 0 || index === state.tabs.length - 1) return state;
  const tabs = state.tabs.slice(0, index + 1);
  return { tabs, activeId: tabs.some((t) => t.id === state.activeId) ? state.activeId : id };
}

// 모든 탭을 닫고 메인 탭 하나로 시작
export function closeAllTabs(): AppTabsState {
  return initialTabs(HOME_PATH);
}

// 끌어서 순서 변경 (to는 놓을 자리: 0 = 맨 앞, tabs.length = 맨 뒤)
export function moveTab(state: AppTabsState, id: string, to: number): AppTabsState {
  const from = state.tabs.findIndex((tab) => tab.id === id);
  if (from < 0) return state;
  const target = Math.max(0, Math.min(state.tabs.length, to));
  const insertAt = target > from ? target - 1 : target;
  if (insertAt === from) return state;
  const tabs = [...state.tabs];
  const [moved] = tabs.splice(from, 1);
  tabs.splice(insertAt, 0, moved);
  return { ...state, tabs };
}

// 탭에 보일 이름 (메뉴 화면은 정해진 이름, 페이지·프로젝트는 불러온 제목을 씀)
const MENU_TITLES: Record<string, string> = {
  "/main": "메인",
  "/work-status": "근무 상황표",
  "/team": "부서원 목록",
  "/contacts": "외부 연락처",
  "/laptops": "노트북 관리",
  "/forms": "공유 보관함",
  "/monitoring": "모니터링",
  "/weekly-report": "주간 업무",
  "/weekly-report/write": "내 주간 업무",
  "/members": "부서 관리",
  "/favorites": "즐겨찾기",
  "/my-work": "나의 업무",
  "/trash": "휴지통",
};

export type TabTarget =
  | { kind: "menu"; title: string }
  | { kind: "document"; id: number }
  | { kind: "space"; id: number }
  | { kind: "other" };

export function tabTarget(path: string): TabTarget {
  const pathname = path.split(/[?#]/)[0];
  const menu = MENU_TITLES[pathname];
  if (menu) return { kind: "menu", title: menu };
  const doc = /^\/(?:documents|wbs|files)\/(\d+)$/.exec(pathname);
  if (doc) return { kind: "document", id: Number(doc[1]) };
  const space = /^\/spaces\/(\d+)$/.exec(pathname);
  if (space) return { kind: "space", id: Number(space[1]) };
  return { kind: "other" };
}
