import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";

import { resolveLunaHome } from "./luna-home.js";
describe("resolveLunaHome", () => {
  test("resolves LUNA_HOME without creating it", () => {
    const parent = mkdtempSync(path.join(tmpdir(), "luna-home-parent-"));
    const lunaHome = path.join(parent, "home");
    try {
      expect(resolveLunaHome({ LUNA_HOME: lunaHome })).toBe(lunaHome);
      expect(existsSync(lunaHome)).toBe(false);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});
