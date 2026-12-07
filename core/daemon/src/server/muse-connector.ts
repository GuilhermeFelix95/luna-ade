import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import express, { type Request, type Response, type Router } from "express";
import type pino from "pino";
import { z } from "zod";
import { createLeanHostClient } from "@getluna/client/node/lean";
import {
  museOperations,
  museOperationPaths,
  projectMuseScheduleResult,
} from "./muse-connector-operations.js";
import { MuseConnectorFilePolicy } from "./muse-connector-file-policy.js";
import { MuseConnectorIngress } from "./muse-connector-ingress.js";
import type { TunnelExposure } from "@getluna/protocol/tunnels";
import type { DaemonPermission } from "@getluna/protocol/messages";
import type { AgentManager } from "./agent/agent-manager.js";
import type { AgentStorage } from "./agent/agent-storage.js";
import type { ProviderSnapshotManager } from "./agent/provider-snapshot-manager.js";
import type { TunnelManager } from "./tunnels/index.js";
import type { FileBackedWorkspaceRegistry } from "./workspace-registry.js";

const CONNECTOR_STATE_FILENAME = "muse-connector.json";
const DESKTOP_BRIDGE_FILENAME = "muse-web-bridge.json";
const TOKEN_PREFIX = "luna_mc_";
const DEFAULT_WAIT_TIMEOUT_MS = 60_000;
const MAX_WAIT_TIMEOUT_MS = 110_000;

const ORCHESTRATOR_DIRECTIVE = `Você é o **Orquestrador** desta sessão no Luna.
- Planeje a tarefa em etapas independentes e execute com clareza.
- Use contexto isolado ao delegar para subagentes, passando apenas objetivo, caminhos exatos e resumo curto.
- Valide o resultado final com testes ou checagens antes de concluir.`;

interface PersistedMuseConnectorState {
  enabled: boolean;
  token: string;
  preferredTunnelProviderId: string | null;
  customPublicUrl: string | null;
}

export interface MuseConnectorAdminStatus {
  enabled: boolean;
  token: string;
  tokenPreview: string;
  openApiPath: string;
  openApiUrl: string | null;
  customPublicUrl: string | null;
  tunnel: {
    active: boolean;
    status: string;
    url: string | null;
    providerId: string | null;
    error: string | null;
    availableProviders: Array<{ id: string; label: string }>;
  };
}

export interface MuseConnectorDependencies {
  lunaHome: string;
  logger: pino.Logger;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  workspaceRegistry: FileBackedWorkspaceRegistry;
  providerSnapshotManager: ProviderSnapshotManager;
  tunnelManager: TunnelManager;
  getDaemonPort: () => number | null;
  getLocalCredential: () => string | null;
  ensureWorkspace: (cwd: string) => Promise<string>;
  createAgent: (input: {
    provider: string;
    model?: string;
    cwd: string;
    workspaceId?: string;
    title?: string;
    initialPrompt: string;
    systemPrompt?: string;
  }) => Promise<{ id: string; workspaceId?: string | null }>;
  sendPrompt: (agentId: string, prompt: string) => Promise<unknown>;
}

const createWorkspaceBodySchema = z.object({
  cwd: z.string().trim().min(1, "cwd is required"),
});

const createTaskBodySchema = z.object({
  prompt: z.string().trim().min(1, "prompt is required").max(50_000),
  provider: z.string().trim().min(1).optional(),
  model: z.string().trim().min(1).optional(),
  workspaceId: z.string().trim().min(1).optional(),
  cwd: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  waitForCompletion: z.boolean().optional().default(true),
  timeoutMs: z.number().int().min(1000).max(MAX_WAIT_TIMEOUT_MS).optional(),
});

const sendMessageBodySchema = z.object({
  prompt: z.string().trim().min(1, "prompt is required").max(50_000),
  waitForCompletion: z.boolean().optional().default(true),
  timeoutMs: z.number().int().min(1000).max(MAX_WAIT_TIMEOUT_MS).optional(),
});

const permissionDecisionBodySchema = z.object({
  behavior: z.enum(["allow", "deny"]),
});

const uiCommandBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("open_browser"),
    url: z.string().trim().url(),
    workspaceId: z.string().trim().min(1).optional(),
    splitWithChat: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("open_settings"),
    section: z.string().trim().min(1).optional(),
  }),
  z.object({
    action: z.literal("switch_workspace"),
    workspaceId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("open_schedules"),
  }),
  z.object({
    action: z.literal("open_muse"),
    workspaceId: z.string().trim().min(1).optional(),
  }),
  z.object({
    action: z.literal("focus_window"),
  }),
]);

const adminEnableBodySchema = z.object({
  enabled: z.boolean(),
  startTunnel: z.boolean().optional(),
  providerId: z.string().trim().min(1).optional(),
  customPublicUrl: z.string().trim().nullable().optional(),
});

const adminTunnelBodySchema = z.object({
  action: z.enum(["start", "stop"]),
  providerId: z.string().trim().min(1).optional(),
});

function normalizeCustomPublicUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("A URL externa precisa começar com https:// ou http://.");
  }
  return parsed.origin;
}

function generateConnectorToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString("hex")}`;
}

function maskToken(token: string): string {
  if (token.length <= 14) return "••••••••";
  return `${token.slice(0, 10)}••••${token.slice(-4)}`;
}

function safeBearerEquals(expectedToken: string, authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = authHeader.slice("Bearer ".length).trim();
  const expectedBuf = Buffer.from(expectedToken, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

function buildOpenApiSpec(serverUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Luna Personal Muse Connector",
      version: "1.1.0",
      description:
        "API pessoal da Luna para o Muse gerenciar projetos/workspaces, provedores, agentes, Orquestrador, permissões e controles da interface (navegador embarcado, configurações e troca de workspace).",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      ...museOperationPaths(),
      "/api/muse-connector/operations": {
        get: {
          operationId: "listOperations",
          summary:
            "Descobre operações de arquivos, terminais, agendamentos e configurações com seus schemas",
          responses: { "200": { description: "Nomes, descrições e JSON Schemas" } },
        },
      },
      "/api/muse-connector/workspaces": {
        get: {
          operationId: "listWorkspaces",
          summary: "Lista workspaces e projetos ativos na Luna",
          responses: { "200": { description: "Lista de workspaces ativos" } },
        },
        post: {
          operationId: "openWorkspace",
          summary: "Abre ou cria um workspace da Luna em uma pasta local",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["cwd"],
                  properties: {
                    cwd: { type: "string", description: "Caminho absoluto da pasta." },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Workspace aberto/criado" } },
        },
      },
      "/api/muse-connector/providers": {
        get: {
          operationId: "listProviders",
          summary: "Lista provedores de IA e modelos disponíveis na Luna",
          responses: { "200": { description: "Lista de provedores e modelos" } },
        },
      },
      "/api/muse-connector/agents": {
        get: {
          operationId: "listAgents",
          summary: "Lista agentes recentes na Luna",
          responses: { "200": { description: "Lista de agentes" } },
        },
      },
      "/api/muse-connector/tasks": {
        post: {
          operationId: "runTask",
          summary: "Cria e executa uma tarefa em um agente da Luna (Codex, Claude, Gemini, etc.)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["prompt"],
                  properties: {
                    prompt: { type: "string" },
                    provider: { type: "string" },
                    model: { type: "string" },
                    workspaceId: { type: "string" },
                    cwd: { type: "string" },
                    title: { type: "string" },
                    waitForCompletion: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Agente criado e status/resposta retornados" } },
        },
      },
      "/api/muse-connector/orchestrator": {
        post: {
          operationId: "runOrchestrator",
          summary: "Cria e inicia um Orquestrador da Luna para tarefas complexas multi-agente",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["prompt"],
                  properties: {
                    prompt: { type: "string" },
                    provider: { type: "string" },
                    model: { type: "string" },
                    workspaceId: { type: "string" },
                    cwd: { type: "string" },
                    title: { type: "string" },
                    waitForCompletion: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Orquestrador iniciado e resposta retornada" } },
        },
      },
      "/api/muse-connector/tasks/{agentId}": {
        get: {
          operationId: "getTask",
          summary: "Consulta o status e a última resposta de um agente da Luna",
          parameters: [{ name: "agentId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Status e última resposta do agente" } },
        },
      },
      "/api/muse-connector/tasks/{agentId}/timeline": {
        get: {
          operationId: "getTaskTimeline",
          summary: "Lê o histórico recente de mensagens e ações do agente",
          parameters: [{ name: "agentId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Itens da timeline do agente" } },
        },
      },
      "/api/muse-connector/tasks/{agentId}/message": {
        post: {
          operationId: "sendTaskMessage",
          summary: "Envia uma nova mensagem para um agente existente na Luna",
          parameters: [{ name: "agentId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["prompt"],
                  properties: {
                    prompt: { type: "string" },
                    waitForCompletion: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Mensagem enviada e resposta retornada" } },
        },
      },
      "/api/muse-connector/tasks/{agentId}/cancel": {
        post: {
          operationId: "cancelTask",
          summary: "Interrompe a execução atual de um agente",
          parameters: [{ name: "agentId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Agente interrompido" } },
        },
      },
      "/api/muse-connector/tasks/{agentId}/permissions": {
        get: {
          operationId: "listTaskPermissions",
          summary: "Lista pedidos de permissão pendentes de um agente",
          parameters: [{ name: "agentId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Lista de permissões pendentes" } },
        },
      },
      "/api/muse-connector/tasks/{agentId}/permissions/{requestId}": {
        post: {
          operationId: "respondTaskPermission",
          summary: "Aprova ou nega um pedido de permissão pendente do agente",
          parameters: [
            { name: "agentId", in: "path", required: true, schema: { type: "string" } },
            { name: "requestId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["behavior"],
                  properties: { behavior: { type: "string", enum: ["allow", "deny"] } },
                },
              },
            },
          },
          responses: { "200": { description: "Permissão respondida" } },
        },
      },
      "/api/muse-connector/ui": {
        post: {
          operationId: "controlLunaUi",
          summary:
            "Controla a interface da Luna Desktop: abrir navegador embarcado, configurações, trocar de workspace, agendamentos ou focar janela",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["action"],
                  properties: {
                    action: {
                      type: "string",
                      enum: [
                        "open_browser",
                        "open_settings",
                        "switch_workspace",
                        "open_schedules",
                        "open_muse",
                        "focus_window",
                      ],
                    },
                    url: { type: "string", description: "Para action=open_browser" },
                    workspaceId: { type: "string" },
                    splitWithChat: { type: "boolean" },
                    section: { type: "string", description: "Para action=open_settings" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Comando enviado para a UI da Luna" } },
        },
      },
    },
  };
}

export class MuseConnectorService {
  private readonly statePath: string;
  private state: PersistedMuseConnectorState = {
    enabled: false,
    token: generateConnectorToken(),
    preferredTunnelProviderId: null,
    customPublicUrl: null,
  };
  private exposureId: string | null = null;
  private readonly ingress = new MuseConnectorIngress();
  private initialized = false;

  constructor(private readonly deps: MuseConnectorDependencies) {
    this.statePath = path.join(deps.lunaHome, CONNECTOR_STATE_FILENAME);
  }

  /** Loads or initializes the personal connector state from `LUNA_HOME`. */
  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const raw = await readFile(this.statePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedMuseConnectorState>;
      this.state = {
        enabled: Boolean(parsed.enabled),
        token:
          typeof parsed.token === "string" && parsed.token.startsWith(TOKEN_PREFIX)
            ? parsed.token
            : generateConnectorToken(),
        preferredTunnelProviderId:
          typeof parsed.preferredTunnelProviderId === "string"
            ? parsed.preferredTunnelProviderId
            : null,
        customPublicUrl: typeof parsed.customPublicUrl === "string" ? parsed.customPublicUrl : null,
      };
    } catch {
      await this.saveState();
    }
  }

  private async saveState(): Promise<void> {
    await mkdir(path.dirname(this.statePath), { recursive: true });
    await writeFile(this.statePath, JSON.stringify(this.state, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  isEnabled(): boolean {
    return this.state.enabled;
  }

  /** Returns true if `hostHeader` matches the active tunnel host or configured custom public URL host. */
  isAllowedPublicHost(hostHeader: string | undefined): boolean {
    if (!hostHeader) return false;
    const normalized = hostHeader.toLowerCase();
    const candidates = [this.findExposure()?.url, this.state.customPublicUrl];
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        if (new URL(candidate).host.toLowerCase() === normalized) {
          return true;
        }
      } catch {
        // ignore invalid URL
      }
    }
    return false;
  }

  private findExposure(): TunnelExposure | null {
    if (!this.exposureId) return null;
    return (
      this.deps.tunnelManager.listExposures().find((item) => item.id === this.exposureId) ?? null
    );
  }

  async getAdminStatus(): Promise<MuseConnectorAdminStatus> {
    await this.init();
    const exposure = this.findExposure();
    const allProviders = await this.deps.tunnelManager.listProviders();
    const tailscaleProviders = allProviders
      .filter((provider) => provider.id.includes("tailscale"))
      .map((provider) => ({ id: provider.id, label: provider.label }));

    const tunnelUrl = exposure?.url ?? null;
    const publicBaseUrl = tunnelUrl ?? this.state.customPublicUrl;
    return {
      enabled: this.state.enabled,
      token: this.state.token,
      tokenPreview: maskToken(this.state.token),
      openApiPath: "/api/muse-connector/openapi.json",
      openApiUrl: publicBaseUrl
        ? `${publicBaseUrl.replace(/\/$/, "")}/api/muse-connector/openapi.json`
        : null,
      customPublicUrl: this.state.customPublicUrl,
      tunnel: {
        active: Boolean(exposure && exposure.state !== "closed" && exposure.state !== "error"),
        status: exposure?.state ?? "stopped",
        url: tunnelUrl,
        providerId: exposure?.providerId ?? this.state.preferredTunnelProviderId ?? "tailscale",
        error: exposure?.error ?? null,
        availableProviders: tailscaleProviders,
      },
    };
  }

  async setEnabled(input: {
    enabled: boolean;
    startTunnel?: boolean;
    providerId?: string;
    customPublicUrl?: string | null;
  }): Promise<MuseConnectorAdminStatus> {
    await this.init();
    this.state.enabled = input.enabled;
    if (input.providerId) {
      this.state.preferredTunnelProviderId = input.providerId;
    }
    if (input.customPublicUrl !== undefined) {
      this.state.customPublicUrl = normalizeCustomPublicUrl(input.customPublicUrl);
    }
    await this.saveState();

    if (!input.enabled) {
      await this.stopTunnel();
    } else if (input.startTunnel) {
      await this.startTunnel(input.providerId);
    }

    return this.getAdminStatus();
  }

  async regenerateToken(): Promise<MuseConnectorAdminStatus> {
    await this.init();
    this.state.token = generateConnectorToken();
    await this.saveState();
    return this.getAdminStatus();
  }

  async startTunnel(preferredProviderId?: string): Promise<MuseConnectorAdminStatus> {
    await this.init();
    if (!this.state.enabled) throw new Error("Ative o Conector Muse antes de iniciar o túnel.");
    if (preferredProviderId && !preferredProviderId.includes("tailscale")) {
      throw new Error("O Conector Muse aceita somente Tailscale Funnel.");
    }
    const existing = this.findExposure();
    if (existing && existing.state !== "closed" && existing.state !== "error") {
      return this.getAdminStatus();
    }

    const providers = await this.deps.tunnelManager.listProviders();
    const chosenProvider =
      (preferredProviderId && providers.find((p) => p.id === preferredProviderId)) ??
      providers.find((p) => p.id.includes("tailscale"));

    if (!chosenProvider) {
      throw new Error("Provedor Tailscale Funnel não encontrado no daemon.");
    }

    this.state.preferredTunnelProviderId = chosenProvider.id;
    await this.saveState();

    const exposureId = "muse-connector-tunnel";
    const port = await this.ingress.start(this.createPublicRouter());
    this.exposureId = exposureId;
    try {
      await this.deps.tunnelManager.expose({
        id: exposureId,
        providerId: chosenProvider.id,
        host: "127.0.0.1",
        port,
        label: "Muse Connector",
        waitForReady: true,
        readyTimeoutMs: 30_000,
      });
    } catch (error) {
      await this.stopTunnel();
      throw error;
    }
    return this.getAdminStatus();
  }

  async stopTunnel(): Promise<MuseConnectorAdminStatus> {
    if (this.exposureId) {
      await this.deps.tunnelManager.close(this.exposureId).catch(() => undefined);
      this.exposureId = null;
    }
    await this.ingress.close();
    return this.getAdminStatus();
  }

  /** Builds the public token-authenticated Express router for Muse Custom Connector calls. */
  createPublicRouter(): Router {
    const router = express.Router();
    router.use(express.json({ limit: "1mb" }));

    router.use(async (_req, res, next) => {
      await this.init();
      if (!this.state.enabled) {
        res.status(403).json({ error: "Muse connector is disabled on this Luna host." });
        return;
      }
      next();
    });

    router.get("/openapi.json", (req, res) => {
      const tunnelUrl = this.findExposure()?.url ?? this.state.customPublicUrl;
      const protocol =
        typeof req.headers["x-forwarded-proto"] === "string"
          ? req.headers["x-forwarded-proto"].split(",")[0]?.trim() || "https"
          : req.protocol || "http";
      const host = req.headers.host ?? "127.0.0.1";
      const serverUrl = tunnelUrl ? tunnelUrl.replace(/\/$/, "") : `${protocol}://${host}`;
      res.json(buildOpenApiSpec(serverUrl));
    });

    router.use((req, res, next) => {
      if (!safeBearerEquals(this.state.token, req.headers.authorization)) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      next();
    });

    router.get("/workspaces", (_req, res) => {
      void this.handleListWorkspaces(res);
    });
    router.get("/operations", (_req, res) => {
      res.json({
        operations: Object.entries(museOperations).map(([name, entry]) => ({
          name,
          description: entry.description,
          inputSchema: z.toJSONSchema(entry.inputSchema),
        })),
      });
    });
    router.post("/operations/:operation", (req, res) => {
      void this.handleOperation(req.params.operation, req, res);
    });
    router.post("/workspaces", (req, res) => {
      void this.handleOpenWorkspace(req, res);
    });
    router.get("/providers", (_req, res) => {
      this.handleListProviders(res);
    });
    router.get("/agents", (_req, res) => {
      void this.handleListAgents(res);
    });
    router.post("/tasks", (req, res) => {
      void this.handleCreateTask(req, res, false);
    });
    router.post("/orchestrator", (req, res) => {
      void this.handleCreateTask(req, res, true);
    });
    router.get("/tasks/:agentId", (req, res) => {
      void this.handleGetTask(req.params.agentId, res);
    });
    router.get("/tasks/:agentId/timeline", (req, res) => {
      void this.handleGetTaskTimeline(req.params.agentId, res);
    });
    router.post("/tasks/:agentId/message", (req, res) => {
      void this.handleSendMessage(req.params.agentId, req, res);
    });
    router.post("/tasks/:agentId/cancel", (req, res) => {
      void this.handleCancelTask(req.params.agentId, res);
    });
    router.get("/tasks/:agentId/permissions", (req, res) => {
      this.handleListPermissions(req.params.agentId, res);
    });
    router.post("/tasks/:agentId/permissions/:requestId", (req, res) => {
      void this.handleRespondPermission(req.params.agentId, req.params.requestId, req, res);
    });
    router.post("/ui", (req, res) => {
      void this.handleUiCommand(req, res);
    });

    return router;
  }

  /** Builds the daemon-auth-protected Express router for Luna UI management. */
  createAdminRouter(): Router {
    const router = express.Router();
    router.use(express.json());

    router.get("/status", (_req, res) => {
      void this.handleAdminStatus(res);
    });

    router.post("/enable", (req, res) => {
      void this.handleAdminEnable(req, res);
    });

    router.post("/regenerate-token", (_req, res) => {
      void this.handleAdminRegenerate(res);
    });

    router.post("/tunnel", (req, res) => {
      void this.handleAdminTunnel(req, res);
    });

    return router;
  }

  private async handleAdminStatus(res: Response): Promise<void> {
    try {
      res.json(await this.getAdminStatus());
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleAdminRegenerate(res: Response): Promise<void> {
    try {
      res.json(await this.regenerateToken());
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleAdminEnable(req: Request, res: Response): Promise<void> {
    const parsed = adminEnableBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    try {
      res.json(await this.setEnabled(parsed.data));
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleAdminTunnel(req: Request, res: Response): Promise<void> {
    const parsed = adminTunnelBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    try {
      if (parsed.data.action === "start") {
        res.json(await this.startTunnel(parsed.data.providerId));
      } else {
        res.json(await this.stopTunnel());
      }
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleListWorkspaces(res: Response): Promise<void> {
    try {
      const active = await this.deps.workspaceRegistry.listActive();
      const workspaces = active.map((workspace) => ({
        id: workspace.workspaceId,
        title: workspace.title,
        projectId: workspace.projectId,
        cwd: workspace.cwd,
      }));
      res.json({ workspaces });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleOpenWorkspace(req: Request, res: Response): Promise<void> {
    const parsed = createWorkspaceBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    try {
      const workspaceId = await this.deps.ensureWorkspace(parsed.data.cwd);
      const workspace = await this.deps.workspaceRegistry.get(workspaceId);
      res.json({
        workspaceId,
        title: workspace?.title ?? null,
        cwd: workspace?.cwd ?? parsed.data.cwd,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private handleListProviders(res: Response): void {
    const snapshot = this.deps.providerSnapshotManager.getSnapshot();
    const providers = snapshot.records.map(({ entry }) => ({
      id: entry.provider,
      label: entry.label,
      available: entry.status === "ready",
      models: (entry.models ?? []).map((model) => ({
        id: model.id,
        label: model.label,
      })),
    }));
    res.json({ providers });
  }

  private async handleListAgents(res: Response): Promise<void> {
    try {
      const records = await this.deps.agentStorage.listActive({ includeArchived: false });
      const agents = records.slice(0, 30).map((record) => {
        const inFlight = this.deps.agentManager.hasInFlightRun(record.id);
        const live = this.deps.agentManager.getAgent(record.id);
        return {
          id: record.id,
          title: record.title,
          provider: record.provider,
          model: live && "model" in live ? (live.model ?? null) : null,
          status: inFlight ? "running" : "idle",
          workspaceId: record.workspaceId,
          cwd: record.cwd,
        };
      });
      res.json({ agents });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleCreateTask(
    req: Request,
    res: Response,
    asOrchestrator: boolean,
  ): Promise<void> {
    const parsed = createTaskBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    try {
      const input = parsed.data;
      const cwd = await this.resolveTaskCwd(input.workspaceId, input.cwd);
      const provider = this.resolveProvider(input.provider);
      const title = input.title ?? (asOrchestrator ? "Orquestrador" : undefined);

      const created = await this.deps.createAgent({
        provider,
        ...(input.model ? { model: input.model } : {}),
        cwd,
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        ...(title ? { title } : {}),
        initialPrompt: input.prompt,
        ...(asOrchestrator ? { systemPrompt: ORCHESTRATOR_DIRECTIVE } : {}),
      });

      if (!input.waitForCompletion) {
        res.json({ agentId: created.id, status: "running", workspaceId: created.workspaceId });
        return;
      }

      const outcome = await this.waitForAgentIdle(
        created.id,
        input.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS,
      );
      res.json({
        agentId: created.id,
        workspaceId: created.workspaceId,
        ...outcome,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleGetTask(agentId: string, res: Response): Promise<void> {
    try {
      const record = await this.deps.agentStorage.get(agentId);
      const live = this.deps.agentManager.getAgent(agentId);
      if (!record && !live) {
        res.status(404).json({ error: "Agent not found" });
        return;
      }
      const inFlight = this.deps.agentManager.hasInFlightRun(agentId);
      const reply = await this.deps.agentManager.getLastAssistantMessage(agentId);
      res.json({
        agentId,
        status: inFlight ? "running" : "idle",
        title: record?.title ?? null,
        provider: record?.provider ?? null,
        model: live && "model" in live ? (live.model ?? null) : null,
        reply,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleGetTaskTimeline(agentId: string, res: Response): Promise<void> {
    try {
      const items = await this.deps.agentManager.getTimeline(agentId);
      res.json({ agentId, items: items.slice(-25) });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleSendMessage(agentId: string, req: Request, res: Response): Promise<void> {
    const parsed = sendMessageBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    try {
      await this.deps.sendPrompt(agentId, parsed.data.prompt);
      if (!parsed.data.waitForCompletion) {
        res.json({ agentId, status: "running" });
        return;
      }
      const outcome = await this.waitForAgentIdle(
        agentId,
        parsed.data.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS,
      );
      res.json({ agentId, ...outcome });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleCancelTask(agentId: string, res: Response): Promise<void> {
    try {
      const result = await this.deps.agentManager.cancelAgentRun(agentId);
      res.json({ agentId, ...result });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private handleListPermissions(agentId: string, res: Response): void {
    try {
      const pending = this.deps.agentManager.getPendingPermissions(agentId);
      res.json({ agentId, pending });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleRespondPermission(
    agentId: string,
    requestId: string,
    req: Request,
    res: Response,
  ): Promise<void> {
    const parsed = permissionDecisionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    try {
      await this.deps.agentManager.respondToPermission(agentId, requestId, {
        behavior: parsed.data.behavior,
      });
      res.json({ ok: true, agentId, requestId, behavior: parsed.data.behavior });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleUiCommand(req: Request, res: Response): Promise<void> {
    const parsed = uiCommandBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    try {
      const raw = await readFile(path.join(this.deps.lunaHome, DESKTOP_BRIDGE_FILENAME), "utf8");
      const bridge = JSON.parse(raw) as { url?: string; token?: string };
      if (!bridge.url || !bridge.token) {
        throw new Error("Luna Desktop UI bridge indisponível.");
      }
      const response = await fetch(`${bridge.url}/ui-command`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bridge.token}`,
        },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(5000),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || `Desktop UI retornou HTTP ${response.status}`);
      }
      res.json({ ok: true, command: parsed.data });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private async handleOperation(name: string, req: Request, res: Response): Promise<void> {
    const operation = Object.hasOwn(museOperations, name) ? museOperations[name] : undefined;
    if (!operation) {
      res.status(404).json({ error: "Unknown Muse operation" });
      return;
    }
    const parsed = operation.inputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const filePolicy = new MuseConnectorFilePolicy(this.deps.lunaHome);
    if (name.startsWith("files.")) {
      const input = parsed.data as {
        cwd: string;
        path?: string;
        parentPath?: string;
        name?: string;
      };
      if (!filePolicy.allowsOperation(input)) {
        res
          .status(403)
          .json({
            error:
              "Acesso direto a ambiente, credenciais ou estado privado da Luna não é permitido.",
          });
        return;
      }
    }
    const port = this.deps.getDaemonPort();
    if (!port) {
      res.status(503).json({ error: "Daemon TCP port unavailable" });
      return;
    }
    const credential = this.deps.getLocalCredential();
    let sessionPermissions: DaemonPermission[] = ["workspace.read", "workspace.write"];
    if (name.startsWith("schedules.")) sessionPermissions = ["automation.manage"];
    if (name.startsWith("settings.")) sessionPermissions = ["daemon.read", "daemon.manage"];
    const client = createLeanHostClient(`127.0.0.1:${port}`, {
      clientId: `muse-connector-${randomBytes(8).toString("hex")}`,
      ...(credential ? { authHeader: `Bearer ${credential}` } : {}),
      connectTimeoutMs: 5000,
      reconnect: { enabled: false },
      sessionPermissions,
    });
    try {
      await client.connect();
    } catch (error) {
      await client.close();
      res.status(503).json({ error: error instanceof Error ? error.message : String(error) });
      return;
    }
    try {
      let result = await operation.execute(client, parsed.data);
      if (name === "files.list") {
        const input = parsed.data as { cwd: string; path: string };
        result = filePolicy.filterListing(input.cwd, input.path, result);
      }
      const outcome = result as { error?: unknown; status?: unknown } | null;
      let status = 200;
      if (outcome?.status === "conflict") status = 409;
      if (outcome?.error) status = 502;
      res
        .status(status)
        .json(name.startsWith("schedules.") ? projectMuseScheduleResult(result) : result);
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      await client.close();
    }
  }

  private async resolveTaskCwd(workspaceId?: string, explicitCwd?: string): Promise<string> {
    if (workspaceId) {
      const workspace = await this.deps.workspaceRegistry.get(workspaceId);
      if (workspace) {
        return workspace.cwd;
      }
    }
    if (explicitCwd) {
      return explicitCwd;
    }
    const active = await this.deps.workspaceRegistry.listActive();
    if (active[0]) {
      return active[0].cwd;
    }
    throw new Error("Informe workspaceId ou cwd (nenhum workspace ativo encontrado).");
  }

  private resolveProvider(requested?: string): string {
    if (requested) return requested;
    const snapshot = this.deps.providerSnapshotManager.getSnapshot();
    const ready = snapshot.records.find(
      ({ entry }) => entry.status === "ready" && entry.provider !== "muse-web",
    );
    if (ready) return ready.entry.provider;
    throw new Error("Nenhum provedor local pronto encontrado. Informe o campo provider.");
  }

  private async waitForAgentIdle(
    agentId: string,
    timeoutMs: number,
  ): Promise<{ status: string; reply: string | null }> {
    const deadline = Date.now() + timeoutMs;
    await new Promise((resolve) => setTimeout(resolve, 400));

    while (Date.now() < deadline) {
      const inFlight = this.deps.agentManager.hasInFlightRun(agentId);
      if (!inFlight) {
        const reply = await this.deps.agentManager.getLastAssistantMessage(agentId);
        return { status: "idle", reply };
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }

    const reply = await this.deps.agentManager.getLastAssistantMessage(agentId);
    return { status: "running", reply };
  }
}
