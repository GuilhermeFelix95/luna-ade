import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";

import { loadOrCreateDaemonKeyPair } from "./daemon-keypair.js";
import { PRIVATE_FILE_MODE } from "./private-files.js";

const MODE_MASK = 0o777;
const PERMISSIVE_FILE_MODE = 0o644;

function createTempHome(): string {
  return mkdtempSync(path.join(tmpdir(), "luna-keypair-"));
}

function modeOf(filePath: string): number {
  return statSync(filePath).mode & MODE_MASK;
}

describe.skipIf(process.platform === "win32")("daemon keypair file permissions", () => {
  test("creates daemon-keypair.json with private permissions", async () => {
    const home = createTempHome();
    try {
      await loadOrCreateDaemonKeyPair(home);

      expect(modeOf(path.join(home, "daemon-keypair.json"))).toBe(PRIVATE_FILE_MODE);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("repairs existing daemon-keypair.json permissions when loading", async () => {
    const home = createTempHome();
    const keypairPath = path.join(home, "daemon-keypair.json");
    try {
      const created = await loadOrCreateDaemonKeyPair(home);
      chmodSync(keypairPath, PERMISSIVE_FILE_MODE);

      const loaded = await loadOrCreateDaemonKeyPair(home);

      expect(loaded.publicKeyB64).toBe(created.publicKeyB64);
      expect(modeOf(keypairPath)).toBe(PRIVATE_FILE_MODE);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

test("stores raw X25519 keys and preserves the daemon public identity on reload", async () => {
  const home = createTempHome();
  try {
    const created = await loadOrCreateDaemonKeyPair(home);
    const stored = JSON.parse(readFileSync(path.join(home, "daemon-keypair.json"), "utf8")) as {
      v: number;
      publicKeyB64: string;
      secretKeyB64: string;
    };

    expect(stored.v).toBe(2);
    expect(Buffer.from(stored.publicKeyB64, "base64")).toHaveLength(32);
    expect(Buffer.from(stored.secretKeyB64, "base64")).toHaveLength(32);
    expect((await loadOrCreateDaemonKeyPair(home)).publicKeyB64).toBe(created.publicKeyB64);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
