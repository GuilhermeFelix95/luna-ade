import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { loadConfig } from "./config.js";

const roots: string[] = [];

async function createLunaHome(config: unknown): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "luna-config-browser-tools-"));
  roots.push(root);
  const lunaHome = path.join(root, ".luna");
  await mkdir(lunaHome, { recursive: true });
  await writeFile(path.join(lunaHome, "config.json"), JSON.stringify(config, null, 2));
  return lunaHome;
}

describe("daemon browser tools config", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  test("defaults browser tools on when config is absent", async () => {
    const home = await createLunaHome({ version: 1 });

    expect(loadConfig(home, { env: {} }).browserToolsEnabled).toBe(true);
  });

  test("loads browser tools opt-out from persisted daemon config", async () => {
    const home = await createLunaHome({
      version: 1,
      daemon: { browserTools: { enabled: false } },
    });

    expect(loadConfig(home, { env: {} }).browserToolsEnabled).toBe(false);
  });
});
