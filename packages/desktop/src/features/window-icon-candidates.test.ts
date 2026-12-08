import path from "node:path";
import { describe, expect, it } from "vitest";
import { getWindowIconCandidates } from "./window-icon-candidates";

const resourcesPath = path.join("/app", "resources");
const assetsDir = path.join("/repo", "packages", "desktop", "assets");

describe("getWindowIconCandidates", () => {
  it("keeps the packaged icons unchanged on Windows", () => {
    expect(
      getWindowIconCandidates({ isPackaged: true, platform: "win32", resourcesPath, assetsDir }),
    ).toEqual([path.join(resourcesPath, "icon.ico"), path.join(resourcesPath, "icon.png")]);
  });

  it("never reads icon-dev assets in packaged builds", () => {
    for (const platform of ["win32", "darwin", "linux"] as const) {
      const candidates = getWindowIconCandidates({
        isPackaged: true,
        platform,
        resourcesPath,
        assetsDir,
      });
      expect(candidates.some((candidate) => candidate.includes("icon-dev"))).toBe(false);
    }
  });

  it("prefers icon-dev.ico on Windows dev builds", () => {
    const candidates = getWindowIconCandidates({
      isPackaged: false,
      platform: "win32",
      resourcesPath,
      assetsDir,
    });
    expect(candidates[0]).toBe(path.join(assetsDir, "icon-dev.ico"));
    expect(candidates[1]).toBe(path.join(assetsDir, "icon-dev.png"));
  });

  it("prefers icon-dev.png on other platforms in dev builds", () => {
    expect(
      getWindowIconCandidates({ isPackaged: false, platform: "linux", resourcesPath, assetsDir }),
    ).toEqual([path.join(assetsDir, "icon-dev.png"), path.join(assetsDir, "icon.png")]);
  });
});
