import { Loader } from "@mantine/core";
import { loadedComponent } from "../loadedComponent";

// 편집기 번들은 본문이 있는 화면에서만 받음
export const CollaborativeEditor = loadedComponent(
  () => import("./CollaborativeEditor").then((module) => module.default), <Loader size="sm" />);

// 본문이 있는 주소로 바로 들어오면 로그인 확인·글 정보를 기다리지 않고 편집기를 함께 받기 시작
export function preloadEditorFor(pathname: string): void {
  if (/^\/(documents|spaces|wbs)\/\d+/.test(pathname)) CollaborativeEditor.preload();
}
