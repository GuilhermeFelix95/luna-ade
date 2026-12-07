import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { ProviderLaunch, ProviderRegistration } from "@getluna/plugin/server/provider";
import type { UsageSourceRegistration } from "@getluna/plugin/server";
import contribute from "../index.server.js";
import { readMuseAccountStatus, runMuseLogin, runMuseLogout } from "../server/auth.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createFakeMuseScript(body: string): Promise<ProviderLaunch> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "muse-auth-test-"));
  tempDirs.push(dir);
  const scriptPath = path.join(dir, "fake-muse.mjs");
  await writeFile(scriptPath, body, "utf8");
  return {
    command: process.execPath,
    args: [scriptPath],
    env: { ...process.env },
    resolved: true,
    resolution: "path",
  };
}

describe("muse-provider auth", () => {
  test("readMuseAccountStatus reports not installed when launch is missing", async () => {
    const status = await readMuseAccountStatus(undefined);
    expect(status.cliInstalled).toBe(false);
    expect(status.state).toBe("unavailable");
    expect(status.hasApiKey).toBe(false);
  });

  test("readMuseAccountStatus reports connected when MSP account/read is authenticated", async () => {
    const launch = await createFakeMuseScript(`
      import readline from "node:readline";
      const rl = readline.createInterface({ input: process.stdin });
      rl.on("line", (line) => {
        const msg = JSON.parse(line);
        if (msg.method === "initialize") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { schema: { fingerprint: "test" } } }) + "\\n");
        } else if (msg.method === "account/read") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { state: "authenticated" } }) + "\\n");
        }
      });
    `);
    launch.env = { ...launch.env, META_API_KEY: "test-key" };

    const status = await readMuseAccountStatus(launch);
    expect(status).toEqual({
      cliInstalled: true,
      state: "connected",
      hasApiKey: true,
    });
  });

  test("readMuseAccountStatus reports loggedOut when MSP account/read returns loggedOut", async () => {
    const launch = await createFakeMuseScript(`
      import readline from "node:readline";
      const rl = readline.createInterface({ input: process.stdin });
      rl.on("line", (line) => {
        const msg = JSON.parse(line);
        if (msg.method === "initialize") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { schema: { fingerprint: "test" } } }) + "\\n");
        } else if (msg.method === "account/read") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { state: "loggedOut" } }) + "\\n");
        }
      });
    `);

    const status = await readMuseAccountStatus(launch);
    expect(status.cliInstalled).toBe(true);
    expect(status.state).toBe("loggedOut");
    expect(status.hasApiKey).toBe(false);
  });

  test("runMuseLogin extracts OAuth URL printed by muse login", async () => {
    const launch = await createFakeMuseScript(`
      if (process.argv.includes("login")) {
        console.log("Open https://auth.meta.com/muse/oauth?code=123 to continue");
        setTimeout(() => process.exit(0), 100);
      }
    `);

    const result = await runMuseLogin(launch);
    expect(result.ok).toBe(true);
    expect(result.authUrl).toBe("https://auth.meta.com/muse/oauth?code=123");
  });

  test("runMuseLogout succeeds when muse logout exits cleanly", async () => {
    const launch = await createFakeMuseScript(`
      if (process.argv.includes("logout")) {
        process.exit(0);
      }
      process.exit(1);
    `);

    const result = await runMuseLogout(launch);
    expect(result).toEqual({ ok: true });
  });

  test("contribute registers muse account RPC handlers", () => {
    const registeredMethods: string[] = [];
    let provider: ProviderRegistration | undefined;
    contribute({
      registerUsageSource: (_source: UsageSourceRegistration) => {},
      registerProvider: (value: ProviderRegistration) => {
        provider = value;
      },
      handle: (contract) => {
        registeredMethods.push(contract.name);
        return () => {};
      },
    });

    expect(provider?.id).toBe("muse");
    expect(registeredMethods).toEqual([
      "muse.account.status",
      "muse.account.login",
      "muse.account.logout",
    ]);
  });
});
