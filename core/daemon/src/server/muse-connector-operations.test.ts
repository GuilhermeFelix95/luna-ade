import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTestLunaDaemon, type TestLunaDaemon } from "./test-utils/luna-daemon.js";
import { projectMuseScheduleResult } from "./muse-connector-operations.js";

describe("Muse operations through HTTP and the real local daemon", () => {
  let daemon: TestLunaDaemon;
  let cwd: string;
  let baseUrl: string;
  let token: string;

  beforeAll(async () => {
    cwd = await mkdtemp(path.join(os.tmpdir(), "muse-operations-"));
    daemon = await createTestLunaDaemon();
    baseUrl = `http://127.0.0.1:${daemon.port}/api/muse-connector`;
    const response = await fetch(`${baseUrl}/admin/enable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    });
    expect(response.status).toBe(200);
    token = ((await response.json()) as { token: string }).token;
  }, 30_000);

  afterAll(async () => {
    await daemon?.close();
    if (cwd) await rm(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function call(name: string, input: unknown = {}) {
    return fetch(`${baseUrl}/operations/${name}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  test("requires auth and publishes schemas for all registered operations", async () => {
    expect((await fetch(`${baseUrl}/operations`)).status).toBe(401);
    const response = await fetch(`${baseUrl}/operations`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { operations: Array<{ name: string }> };
    expect(body.operations.map((entry) => entry.name)).toEqual(
      expect.arrayContaining([
        "files.read",
        "terminals.create",
        "schedules.create",
        "settings.patch",
      ]),
    );
    expect((await call("not-an-operation")).status).toBe(404);
    expect((await call("files.read", { cwd })).status).toBe(400);
  });

  test("creates, reads, writes with conflict detection, renames, duplicates and deletes real files", async () => {
    expect(
      (await call("files.create", { cwd, parentPath: "", name: "notes.txt", kind: "file" })).status,
    ).toBe(200);
    const read = (await (await call("files.read", { cwd, path: "notes.txt" })).json()) as {
      modifiedAt: string;
      revision: string;
      content: string;
    };
    expect(read.content).toBe("");
    const writeInput = {
      cwd,
      path: "notes.txt",
      content: "Muse conectado",
      expectedModifiedAt: read.modifiedAt,
      expectedRevision: read.revision,
    };
    expect((await call("files.write", writeInput)).status).toBe(200);
    expect(await readFile(path.join(cwd, "notes.txt"), "utf8")).toBe("Muse conectado");
    expect((await call("files.write", writeInput)).status).toBe(409);
    expect(
      (await call("files.rename", { cwd, path: "notes.txt", name: "renamed.txt" })).status,
    ).toBe(200);
    expect((await call("files.duplicate", { cwd, path: "renamed.txt" })).status).toBe(200);
    expect((await call("files.list", { cwd, path: "" })).status).toBe(200);
    expect((await call("files.delete", { cwd, path: "renamed.txt" })).status).toBe(200);
    expect(
      (await call("files.read", { cwd: daemon.lunaHome, path: "muse-connector.json" })).status,
    ).toBe(403);
  });

  test("creates a real terminal, writes input, captures output, renames and kills it", async () => {
    const workspaceResponse = await fetch(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ cwd }),
    });
    expect(workspaceResponse.status).toBe(200);
    const { workspaceId } = (await workspaceResponse.json()) as { workspaceId: string };
    const response = await call("terminals.create", {
      cwd,
      workspaceId,
      command: process.execPath,
      args: [
        "-e",
        "process.stdin.resume(); process.stdin.on('data', d => console.log('MUSE_ECHO:' + d.toString().trim()));",
      ],
    });
    const responseText = await response.text();
    expect(response.status, responseText).toBe(200);
    const { terminal } = JSON.parse(responseText) as { terminal: { id: string } };
    const created = { terminalId: terminal.id };
    expect(created.terminalId).toEqual(expect.any(String));
    try {
      expect((await call("terminals.list")).status).toBe(200);
      expect(
        (await call("terminals.write", { terminalId: created.terminalId, text: "hello\r" })).status,
      ).toBe(200);
      await expect
        .poll(
          async () =>
            JSON.stringify(
              await (
                await call("terminals.capture", { terminalId: created.terminalId, stripAnsi: true })
              ).json(),
            ),
          { timeout: 10_000 },
        )
        .toContain("MUSE_ECHO:hello");
      expect(
        (await call("terminals.rename", { terminalId: created.terminalId, title: "Muse test" }))
          .status,
      ).toBe(200);
    } finally {
      expect((await call("terminals.kill", { terminalId: created.terminalId })).status).toBe(200);
    }
  }, 20_000);

  test("persists operational settings and refuses credentials and unlisted fields", async () => {
    expect((await call("settings.patch", { idleRuntimeCleanup: false })).status).toBe(200);
    const response = await call("settings.get");
    expect(await response.json()).toMatchObject({ idleRuntimeCleanup: false });
    expect((await call("settings.patch", { envOverrides: { SECRET: "hidden" } })).status).toBe(400);
    const settings = await (await call("settings.get")).json();
    expect(settings).not.toHaveProperty("envOverrides");
    expect(settings).not.toHaveProperty("providers");
    expect(settings).not.toHaveProperty("plugins");
  });

  test("denies direct dotenv and credential access, including aliases and mutation destinations", async () => {
    await writeFile(path.join(cwd, ".env.local"), "MUSE_TEST_SECRET=not-a-real-secret");
    await mkdir(path.join(cwd, ".ssh"));
    await writeFile(path.join(cwd, ".ssh", "id_test"), "not-a-real-key");
    await symlink(path.join(cwd, ".ssh"), path.join(cwd, "public-alias"), "junction");
    expect((await call("files.read", { cwd, path: ".env.local" })).status).toBe(403);
    expect((await call("files.read", { cwd, path: "public-alias/id_test" })).status).toBe(403);
    expect(
      (await call("files.create", { cwd, parentPath: "", name: ".env", kind: "file" })).status,
    ).toBe(403);
    expect(
      (await call("files.rename", { cwd, path: "notes copy.txt", name: ".env.production" })).status,
    ).toBe(403);
    const listing = (await (await call("files.list", { cwd, path: "" })).json()) as {
      entries: Array<{ name: string }>;
    };
    expect(listing.entries.map((entry) => entry.name)).not.toEqual(
      expect.arrayContaining([".env.local", ".ssh", "public-alias"]),
    );
  });

  test("creates, inspects, updates, pauses, resumes, runs and deletes schedules", async () => {
    const response = await call("schedules.create", {
      prompt: "Teste Muse",
      cadence: { type: "cron", expression: "0 0 1 1 *", timezone: "America/Fortaleza" },
      target: { type: "new-agent", config: { provider: "codex", cwd } },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { schedule: { id: string } };
    const id = body.schedule.id;
    expect((await call("schedules.list")).status).toBe(200);
    expect((await call("schedules.inspect", { id })).status).toBe(200);
    expect((await call("schedules.update", { id, name: "Teste atualizado" })).status).toBe(200);
    expect((await call("schedules.pause", { id })).status).toBe(200);
    expect((await call("schedules.resume", { id })).status).toBe(200);
    expect((await call("schedules.run-once", { id })).status).toBe(200);
    expect((await call("schedules.logs", { id })).status).toBe(200);
    expect((await call("schedules.delete", { id })).status).toBe(200);
    expect((await call("schedules.inspect", { id })).status).toBe(502);
  });

  test("does not expose private launch options from existing schedules", () => {
    expect(
      projectMuseScheduleResult({
        schedule: {
          id: "scheduled",
          target: {
            type: "new-agent",
            config: {
              provider: "codex",
              cwd: "/project",
              mcpServers: { secret: "must-not-leak" },
              providerOptions: { env: { KEY: "must-not-leak" } },
            },
          },
        },
      }),
    ).toEqual({
      schedule: {
        id: "scheduled",
        target: { type: "new-agent", config: { provider: "codex", cwd: "/project" } },
      },
    });
  });
});
