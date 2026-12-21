// 첨부파일 하나당 업로드 한도 (서버 application.yml MAX_UPLOAD_SIZE 기본값·docker-compose.yml과 같은 값)
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

// 업로드 칸 옆 안내 문구
export const UPLOAD_LIMIT_NOTICE = "20MB 이하의 파일만 등록 가능합니다.";

export function isOverUploadLimit(file: { size: number }): boolean {
  return file.size > MAX_UPLOAD_BYTES;
}

// 한도를 넘은 파일을 올리려 할 때 띄우는 경고
export function oversizeWarning(names: string[]): string {
  return `20MB를 초과하는 파일은 등록할 수 없습니다. (${names.join(", ")})`;
}
