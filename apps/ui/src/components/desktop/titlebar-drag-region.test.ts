import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WINDOW_NO_DRAG_DATASET } from "./titlebar-drag-region";

describe("Electron titlebar no-drag regions", () => {
  it("applies -webkit-app-region: no-drag to descendants of [data-window-no-drag]", () => {
    const indexHtmlPath = path.resolve(process.cwd(), "public/index.html");
    const html = readFileSync(indexHtmlPath, "utf8");
    expect(html).toContain("[data-window-no-drag],");
    expect(html).toContain("[data-window-no-drag] *,");
    expect(html).toContain("-webkit-app-region: no-drag !important;");
  });

  it("exports the expected window-no-drag dataset key", () => {
    expect(WINDOW_NO_DRAG_DATASET).toEqual({ "window-no-drag": "" });
  });
});
