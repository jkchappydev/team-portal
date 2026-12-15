import { describe, expect, it, vi } from "vitest";
import type { ExportBlock } from "./blockModel";
import { attachImageWidths } from "./pdfAssets";

describe("attachImageWidths", () => {
  it("폭을 정하지 않은 이미지(안쪽 블록 포함)에만 원래 폭을 붙이고, 폭을 정한 이미지는 그대로 둔다", async () => {
    const blocks = [
      { type: "image", props: { url: "/a.png" } },
      { type: "image", props: { url: "/b.png", previewWidth: 400 } },
      { type: "columnList", props: {}, children: [{ type: "column", props: {}, children: [{ type: "image", props: { url: "/c.png" } }] }] },
      { type: "paragraph", props: {} },
    ] as unknown as ExportBlock[];
    const measure = vi.fn(async (url: string) => (url === "/a.png" ? 355 : 639));

    const result = await attachImageWidths(blocks, measure);

    expect(measure.mock.calls.map(([url]) => url)).toEqual(["/a.png", "/c.png"]);
    expect(result[0].props).toEqual({ url: "/a.png", naturalWidth: 355 });
    expect(result[1].props).toEqual({ url: "/b.png", previewWidth: 400 });
    expect(result[2].children![0].children![0].props).toEqual({ url: "/c.png", naturalWidth: 639 });
  });

  it("원래 폭을 읽지 못한 이미지는 폭 없이 그대로 둔다", async () => {
    const blocks = [{ type: "image", props: { url: "/broken.png" } }] as unknown as ExportBlock[];
    const result = await attachImageWidths(blocks, async () => null);
    expect(result[0].props).toEqual({ url: "/broken.png" });
  });
});
