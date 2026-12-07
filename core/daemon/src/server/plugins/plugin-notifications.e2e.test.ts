import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { SessionOutboundMessage } from "@getluna/protocol/messages";
import { resolveDaemonVersion } from "../daemon-version.js";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestLunaDaemon } from "../test-utils/luna-daemon.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function writeNotificationPlugin(pluginId: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), `luna-${pluginId}-`));
  roots.push(dir);
  await writeFile(
    path.join(dir, "luna-plugin.json"),
    JSON.stringify({
      id: pluginId,
      requirements: { luna: `>=${resolveDaemonVersion(import.meta.url)}` },
    }),
  );
  await writeFile(
    path.join(dir, "index.server.ts"),
    `import { defineRpc } from "@getluna/plugin";
import type {
  PluginNotificationSendInput,
  PluginServerContext,
} from "@getluna/plugin/server";
import { z } from "zod";

const sendRpc = defineRpc({
  name: "notify",
  input: z.unknown(),
  output: z.unknown(),
});

export default function contribute(server: PluginServerContext) {
  server.handle(sendRpc, async (input) => {
    return await server.notifications.send(input as PluginNotificationSendInput);
  });
  return () => undefined;
}
`,
  );
  return dir;
}

describe("plugin notifications E2E", () => {
  test("delivers in-app plugin.notification when client is present, suppresses when focused on target agent, and enforces dedup, rate limit, and 1024-byte data limit", async () => {
    const daemon = await createTestLunaDaemon();
    const client = new DaemonClient({
      url: `ws://127.0.0.1:${daemon.port}/ws`,
      appVersion: "0.18.0",
    });

    try {
      await client.connect();
      expect(client.getLastServerInfoMessage()?.features?.pluginNotifications).toBe(true);

      await client.patchDaemonConfig({ pluginsEnabled: true });
      const pluginDir = await writeNotificationPlugin("ci-alerts");
      await expect(client.installDirectoryPlugin(pluginDir)).resolves.toMatchObject({
        id: "ci-alerts",
        status: "running",
      });

      const received: Array<
        Extract<SessionOutboundMessage, { type: "plugin.notification" }>["payload"]
      > = [];
      const feed = client.observeEvents(["plugin.notification"], { notifications: true });
      feed.subscribe({
        snapshot: () => undefined,
        update: (message) => {
          if (message.type === "plugin.notification") {
            received.push(message.payload);
          }
        },
      });
      await feed.ready;

      // Client is present and looking at agent-other -> shouldNotify: true.
      client.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: "agent-other",
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      const first = (await client.invokePluginRpc("ci-alerts", "notify", {
        title: "Build failed",
        body: "Main branch check failed",
        key: "build:101",
        open: { type: "agent", agentId: "agent-target" },
        data: { buildId: 101, branch: "main" },
      })) as { status: string; notificationId?: string };

      expect(first).toEqual({
        status: "sent",
        notificationId: expect.any(String),
      });

      await expect.poll(() => received.length).toBe(1);
      expect(received[0]).toMatchObject({
        pluginId: "ci-alerts",
        notificationId: first.notificationId,
        title: "Build failed",
        body: "Main branch check failed",
        open: { type: "agent", agentId: "agent-target" },
        data: { buildId: 101, branch: "main" },
        shouldNotify: true,
      });
      // Duplicate key within 60 s -> deduplicated, no new event emitted
      const duplicate = await client.invokePluginRpc("ci-alerts", "notify", {
        title: "Build failed again",
        body: "Same key",
        key: "build:101",
      });
      expect(duplicate).toEqual({ status: "deduplicated" });
      expect(received).toHaveLength(1);

      // Oversized data (> 1024 UTF-8 bytes) -> rejected over IPC via notification.error
      await expect(
        client.invokePluginRpc("ci-alerts", "notify", {
          title: "Oversized",
          body: "Too big",
          data: { blob: "x".repeat(1025) },
        }),
      ).rejects.toThrow("must not exceed 1024 UTF-8 bytes");

      // Present client actively focused on open.agentId -> shouldNotify: false.
      client.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: "agent-target",
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      const focusedSend = (await client.invokePluginRpc("ci-alerts", "notify", {
        title: "Agent update",
        body: "You are already watching this agent",
        open: { type: "agent", agentId: "agent-target" },
      })) as { status: string; notificationId?: string };
      expect(focusedSend.status).toBe("sent");
      await expect.poll(() => received.length).toBe(2);
      expect(received[1]).toMatchObject({
        notificationId: focusedSend.notificationId,
        shouldNotify: false,
      });

      // Consume remaining 8 tokens in the 10-token burst bucket
      for (let i = 3; i <= 10; i++) {
        await expect(
          client.invokePluginRpc("ci-alerts", "notify", {
            title: `Burst ${i}`,
            body: "Counting tokens",
          }),
        ).resolves.toMatchObject({ status: "sent" });
      }
      await expect.poll(() => received.length).toBe(10);

      // 11th notification in burst -> rate_limited
      const rateLimited = await client.invokePluginRpc("ci-alerts", "notify", {
        title: "Burst 11",
        body: "Should be rate limited",
      });
      expect(rateLimited).toEqual({ status: "rate_limited" });
      expect(received).toHaveLength(10);

      await feed.release();
    } finally {
      await client.close().catch(() => undefined);
      await daemon.close();
    }
  }, 60_000);
});
