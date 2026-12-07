import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";

export function isolateLunaHome(): void {
  let previousHome: string | undefined;
  let home: string | undefined;

  beforeAll(async () => {
    previousHome = process.env.LUNA_HOME;
    home = await mkdtemp(path.join(tmpdir(), "luna-test-home-"));
    process.env.LUNA_HOME = home;
  });

  afterAll(async () => {
    if (previousHome === undefined) {
      delete process.env.LUNA_HOME;
    } else {
      process.env.LUNA_HOME = previousHome;
    }
    if (home) {
      await rm(home, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}
