// PDF 내보내기용 한글 글꼴(Pretendard otf)을 public/fonts로 복사 (개발·빌드 시작 때 실행, Git에는 올리지 않음)
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const source = join(dirname(require.resolve("pretendard/package.json")), "dist/public/static");
const target = new URL("../public/fonts/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const name of ["Pretendard-Regular.otf", "Pretendard-Bold.otf"]) {
  copyFileSync(join(source, name), new URL(name, target));
}
