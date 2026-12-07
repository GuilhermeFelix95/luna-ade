import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { MuseConnectorService } from "./muse-connector.js";

const tempDirs: string[] = [];
const servers: Server[] = [];
const services: MuseConnectorService[] = [];

afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.stopTunnel()));
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createHarness(providerIds = ["tailscale", "cloudflared"]) {
  const lunaHome = await mkdtemp(path.join(os.tmpdir(), "muse-connector-test-"));
  tempDirs.push(lunaHome);

  const createAgent = vi.fn(async () => ({ id: "agent-1", workspaceId: "ws-1" }));
  const sendPrompt = vi.fn(async () => undefined);
  const ensureWorkspace = vi.fn(async () => "ws-2");
  const cancelAgentRun = vi.fn(async () => ({ status: "settled" }));
  const respondToPermission = vi.fn(async () => undefined);
  const exposures: Array<{
    id: string;
    providerId: string;
    state: string;
    url: string | null;
    error: string | null;
  }> = [];
  const tunnelTargets: Array<{ port: number }> = [];

  const service = new MuseConnectorService({
    lunaHome,
    logger: pino({ level: "silent" }),
    agentManager: {
      getAgent: () => ({ state: "idle", model: "gpt-5.4" }),
      hasInFlightRun: () => false,
      getLastAssistantMessage: async () => "Landing page criada com sucesso.",
      getTimeline: async () => [{ type: "assistant_message", id: "m1", text: "Tudo certo" }],
      getPendingPermissions: () => [{ id: "perm-1", toolName: "bash" }],
      respondToPermission,
      cancelAgentRun,
    } as never,
    agentStorage: {
      listActive: async () => [
        {
          id: "agent-1",
          title: "Landing page",
          provider: "codex",
          workspaceId: "ws-1",
          cwd: "/tmp/meu-projeto",
        },
      ],
      get: async () => ({
        id: "agent-1",
        title: "Landing page",
        provider: "codex",
      }),
    } as never,
    workspaceRegistry: {
      listActive: async () => [
        {
          workspaceId: "ws-1",
          title: "Meu Projeto",
          projectId: "proj-1",
          cwd: "/tmp/meu-projeto",
        },
      ],
      get: async (id: string) =>
        id === "ws-1" ? { workspaceId: "ws-1", cwd: "/tmp/meu-projeto" } : undefined,
    } as never,
    providerSnapshotManager: {
      getSnapshot: () => ({
        cwd: "/tmp/meu-projeto",
        records: [
          {
            contentHash: "hash-1",
            entry: {
              provider: "codex",
              label: "Codex",
              status: "ready",
              env: { SECRET_KEY: "must-never-leak" },
              models: [{ id: "gpt-5.4", label: "GPT 5.4" }],
            },
          },
        ],
      }),
    } as never,
    tunnelManager: {
      listExposures: () => exposures,
      listProviders: async () =>
        [
          { id: "tailscale", label: "Tailscale Funnel" },
          { id: "cloudflared", label: "Cloudflare Tunnel" },
        ].filter((provider) => providerIds.includes(provider.id)),
      expose: vi.fn(async (input: { id: string; providerId: string; port: number }) => {
        tunnelTargets.push(input);
        const url =
          input.providerId === "tailscale"
            ? "https://guilherme-pc.tailnet.ts.net"
            : "https://quick-test.trycloudflare.com";
        exposures.push({
          id: input.id,
          providerId: input.providerId,
          state: "ready",
          url,
          error: null,
        });
      }),
      close: vi.fn(async (id: string) => {
        const idx = exposures.findIndex((e) => e.id === id);
        if (idx >= 0) exposures.splice(idx, 1);
        return true;
      }),
    } as never,
    getDaemonPort: () => 6788,
    getLocalCredential: () => null,
    ensureWorkspace,
    createAgent,
    sendPrompt,
  });

  await service.init();
  services.push(service);
  const app = express();
  app.use((req, res, next) => {
    const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
    const isLocal = !hostHeader || hostHeader.startsWith("127.0.0.1:");
    const isAllowedExternal =
      service.isEnabled() &&
      req.path.startsWith("/api/muse-connector/") &&
      !req.path.startsWith("/api/muse-connector/admin") &&
      service.isAllowedPublicHost(hostHeader);
    if (!isLocal && !isAllowedExternal) {
      res.status(403).json({ error: "Invalid Host header" });
      return;
    }
    next();
  });
  app.use("/api/muse-connector/admin", service.createAdminRouter());
  app.use("/api/muse-connector", service.createPublicRouter());

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected TCP address");
  }
  const origin = `http://127.0.0.1:${address.port}`;

  return {
    service,
    lunaHome,
    origin,
    baseUrl: `${origin}/api/muse-connector`,
    adminUrl: `${origin}/api/muse-connector/admin`,
    createAgent,
    sendPrompt,
    ensureWorkspace,
    cancelAgentRun,
    respondToPermission,
    tunnelTargets,
  };
}

async function startUiBridgeStub(received: unknown[]): Promise<number> {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      received.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  servers.push(server);
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Expected TCP address");
  return addr.port;
}

describe("MuseConnectorService security and E2E API", () => {
  test("exposes only connector routes on a dedicated port, even with a forged local Host header", async () => {
    const { service, tunnelTargets } = await createHarness();
    const { token } = await service.setEnabled({ enabled: true });
    await service.startTunnel();
    expect(tunnelTargets[0]?.port).not.toBe(6788);
    const target = `http://127.0.0.1:${tunnelTargets[0]?.port}`;
    const headers = { Authorization: `Bearer ${token}`, Host: "localhost" };
    expect((await fetch(`${target}/api/muse-connector/workspaces`, { headers })).status).toBe(200);
    expect((await fetch(`${target}/api/muse-connector/admin/status`, { headers })).status).toBe(
      404,
    );
    expect((await fetch(`${target}/api/health`, { headers })).status).toBe(404);
  });
  test("never starts Cloudflare when Tailscale is missing or explicitly overridden", async () => {
    const { service } = await createHarness(["cloudflared"]);
    await service.setEnabled({ enabled: true });
    await expect(service.startTunnel()).rejects.toThrow("Tailscale");
    await expect(service.startTunnel("cloudflared")).rejects.toThrow("Tailscale");
    expect((await service.getAdminStatus()).tunnel.active).toBe(false);
  });

  test("rejects starting a tunnel while the connector is disabled", async () => {
    const { service } = await createHarness();
    await expect(service.startTunnel()).rejects.toThrow(/ativ/i);
  });

  test("is disabled by default and rejects public calls with 403", async () => {
    const { service, baseUrl } = await createHarness();
    const status = await service.getAdminStatus();
    expect(status.enabled).toBe(false);

    const res = await fetch(`${baseUrl}/workspaces`, {
      headers: { Authorization: `Bearer ${status.token}` },
    });
    expect(res.status).toBe(403);
  });

  test("rejects missing or invalid bearer token with 401 and invalidates old token on regenerate", async () => {
    const { baseUrl, adminUrl } = await createHarness();
    const enableRes = await fetch(`${adminUrl}/enable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    });
    const enabled = (await enableRes.json()) as { token: string };

    const unauth = await fetch(`${baseUrl}/workspaces`);
    expect(unauth.status).toBe(401);

    const wrong = await fetch(`${baseUrl}/workspaces`, {
      headers: { Authorization: "Bearer wrong-token" },
    });
    expect(wrong.status).toBe(401);

    const oldToken = enabled.token;
    const rotatedRes = await fetch(`${adminUrl}/regenerate-token`, { method: "POST" });
    const rotated = (await rotatedRes.json()) as { token: string };
    expect(rotated.token).not.toBe(oldToken);

    const oldRes = await fetch(`${baseUrl}/workspaces`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    expect(oldRes.status).toBe(401);

    const newRes = await fetch(`${baseUrl}/workspaces`, {
      headers: { Authorization: `Bearer ${rotated.token}` },
    });
    expect(newRes.status).toBe(200);
  });

  test("E2E flow: custom URL, Tailscale tunnel, OpenAPI, task creation, follow-up message, and shutdown", async () => {
    const {
      service,
      lunaHome,
      baseUrl,
      adminUrl,
      createAgent,
      sendPrompt,
      ensureWorkspace,
      cancelAgentRun,
      respondToPermission,
    } = await createHarness();

    // 1. Enable connector with custom ngrok URL
    const enableRes = await fetch(`${adminUrl}/enable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: true,
        customPublicUrl: "https://meu-muse.ngrok-free.app/extra-path",
      }),
    });
    expect(enableRes.status).toBe(200);
    const enabledStatus = (await enableRes.json()) as {
      token: string;
      customPublicUrl: string | null;
      openApiUrl: string | null;
    };
    expect(enabledStatus.customPublicUrl).toBe("https://meu-muse.ngrok-free.app");
    expect(enabledStatus.openApiUrl).toBe(
      "https://meu-muse.ngrok-free.app/api/muse-connector/openapi.json",
    );
    expect(service.isAllowedPublicHost("meu-muse.ngrok-free.app")).toBe(true);
    expect(service.isAllowedPublicHost("evil.example.com")).toBe(false);

    // 2. Start Tailscale Funnel tunnel via admin endpoint
    const tunnelRes = await fetch(`${adminUrl}/tunnel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", providerId: "tailscale" }),
    });
    expect(tunnelRes.status).toBe(200);
    const tunnelStatus = (await tunnelRes.json()) as {
      openApiUrl: string | null;
      tunnel: { active: boolean; providerId: string | null; url: string | null };
    };
    expect(tunnelStatus.tunnel.active).toBe(true);
    expect(tunnelStatus.tunnel.providerId).toBe("tailscale");
    expect(tunnelStatus.tunnel.url).toBe("https://guilherme-pc.tailnet.ts.net");
    expect(tunnelStatus.openApiUrl).toBe(
      "https://guilherme-pc.tailnet.ts.net/api/muse-connector/openapi.json",
    );

    // 3. OpenAPI spec uses active tunnel URL
    const openapiRes = await fetch(`${baseUrl}/openapi.json`);
    expect(openapiRes.status).toBe(200);
    const openapi = (await openapiRes.json()) as {
      openapi: string;
      servers: Array<{ url: string }>;
      paths: Record<string, unknown>;
    };
    expect(openapi.openapi).toBe("3.1.0");
    expect(openapi.servers[0]?.url).toBe("https://guilherme-pc.tailnet.ts.net");

    const authHeaders = {
      Authorization: `Bearer ${enabledStatus.token}`,
      "Content-Type": "application/json",
    };

    // 4. List workspaces & providers (verifying no env secrets leak)
    const wsRes = await fetch(`${baseUrl}/workspaces`, { headers: authHeaders });
    expect(wsRes.status).toBe(200);
    const wsJson = (await wsRes.json()) as { workspaces: Array<{ id: string }> };
    expect(wsJson.workspaces[0]?.id).toBe("ws-1");

    const providersRes = await fetch(`${baseUrl}/providers`, { headers: authHeaders });
    const providersText = await providersRes.text();
    expect(providersRes.status).toBe(200);
    expect(providersText).not.toContain("must-never-leak");

    // 5. Create task -> Get task -> Send follow-up message
    const taskRes = await fetch(`${baseUrl}/tasks`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        prompt: "Crie uma landing page",
        provider: "codex",
        model: "gpt-5.4",
        workspaceId: "ws-1",
      }),
    });
    expect(taskRes.status).toBe(200);
    expect(await taskRes.json()).toEqual({
      agentId: "agent-1",
      workspaceId: "ws-1",
      status: "idle",
      reply: "Landing page criada com sucesso.",
    });
    expect(createAgent).toHaveBeenCalledTimes(1);

    const getTaskRes = await fetch(`${baseUrl}/tasks/agent-1`, { headers: authHeaders });
    expect(getTaskRes.status).toBe(200);

    const msgRes = await fetch(`${baseUrl}/tasks/agent-1/message`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ prompt: "Agora adicione modo escuro" }),
    });
    expect(msgRes.status).toBe(200);
    expect(sendPrompt).toHaveBeenCalledWith("agent-1", "Agora adicione modo escuro");

    // 5b. Open workspace, Orchestrator, timeline, permissions, cancel, and UI control
    const openWsRes = await fetch(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ cwd: "/tmp/novo-projeto" }),
    });
    expect(openWsRes.status).toBe(200);
    expect(ensureWorkspace).toHaveBeenCalledWith("/tmp/novo-projeto");

    const orchRes = await fetch(`${baseUrl}/orchestrator`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ prompt: "Orquestre o projeto", workspaceId: "ws-1" }),
    });
    expect(orchRes.status).toBe(200);

    const timelineRes = await fetch(`${baseUrl}/tasks/agent-1/timeline`, { headers: authHeaders });
    expect(timelineRes.status).toBe(200);

    const permsRes = await fetch(`${baseUrl}/tasks/agent-1/permissions`, { headers: authHeaders });
    expect(permsRes.status).toBe(200);

    const allowRes = await fetch(`${baseUrl}/tasks/agent-1/permissions/perm-1`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ behavior: "allow" }),
    });
    expect(allowRes.status).toBe(200);
    expect(respondToPermission).toHaveBeenCalledWith("agent-1", "perm-1", { behavior: "allow" });

    const cancelRes = await fetch(`${baseUrl}/tasks/agent-1/cancel`, {
      method: "POST",
      headers: authHeaders,
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelAgentRun).toHaveBeenCalledWith("agent-1");

    const uiBridgeReceived: unknown[] = [];
    const uiPort = await startUiBridgeStub(uiBridgeReceived);
    await writeFile(
      path.join(lunaHome, "muse-web-bridge.json"),
      JSON.stringify({ url: `http://127.0.0.1:${uiPort}`, token: "ui-secret" }),
      "utf8",
    );
    const uiRes = await fetch(`${baseUrl}/ui`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ action: "open_browser", url: "https://example.com" }),
    });
    expect(uiRes.status).toBe(200);
    expect(uiBridgeReceived).toEqual([{ action: "open_browser", url: "https://example.com" }]);

    // 6. Disable connector -> closes tunnel and blocks subsequent calls
    const disableRes = await fetch(`${adminUrl}/enable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    const disabledStatus = (await disableRes.json()) as {
      enabled: boolean;
      tunnel: { active: boolean };
    };
    expect(disabledStatus.enabled).toBe(false);
    expect(disabledStatus.tunnel.active).toBe(false);

    const blockedAfterDisable = await fetch(`${baseUrl}/workspaces`, { headers: authHeaders });
    expect(blockedAfterDisable.status).toBe(403);
  });
});
