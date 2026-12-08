import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PluginServerContext } from "@getluna/plugin/server";
import {
  negotiateProviderCapabilities,
  type ProviderCatalog,
  type ProviderConnection,
  type ProviderEvent,
  type ProviderInput,
  type ProviderPrompt,
  type ProviderRegistration,
  type ProviderStatus,
} from "@getluna/plugin/server/provider";

const SUPPORTED_CAPABILITIES = ["prompt.message", "session.configure"] as const;
const BRIDGE_FILENAME = "muse-web-bridge.json";

interface BridgeConfig {
  url: string;
  token: string;
}

interface BridgeStatusResponse {
  connected: boolean;
  cookieCount: number;
  url: string;
}

function resolveHome(): string {
  return process.env.LUNA_HOME || path.join(os.homedir(), ".luna");
}

async function readBridgeConfig(): Promise<BridgeConfig | null> {
  try {
    const raw = await readFile(path.join(resolveHome(), BRIDGE_FILENAME), "utf8");
    const parsed = JSON.parse(raw) as Partial<BridgeConfig>;
    if (typeof parsed.url === "string" && typeof parsed.token === "string") {
      return { url: parsed.url, token: parsed.token };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchBridgeStatus(): Promise<ProviderStatus> {
  const bridge = await readBridgeConfig();
  if (!bridge) {
    return {
      available: false,
      diagnostic: "Abra a Luna Desktop e conecte sua conta em muse.ai pelo ícone Conta Muse.",
    };
  }
  try {
    const response = await fetch(`${bridge.url}/status`, {
      headers: { Authorization: `Bearer ${bridge.token}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      return {
        available: false,
        diagnostic: `Ponte Muse Web retornou HTTP ${response.status}.`,
      };
    }
    const status = (await response.json()) as BridgeStatusResponse;
    if (!status.connected) {
      return {
        available: false,
        diagnostic: "Clique no ícone do Muse na sidebar para entrar em muse.ai.",
      };
    }
    return { available: true };
  } catch {
    return {
      available: false,
      diagnostic: "Ponte Muse Web indisponível. Verifique se a Luna Desktop está aberta.",
    };
  }
}

async function sendBridgePrompt(prompt: string): Promise<string> {
  const bridge = await readBridgeConfig();
  if (!bridge) {
    throw new Error("Ponte Muse Web indisponível. Abra pela Luna Desktop.");
  }
  const response = await fetch(`${bridge.url}/prompt`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${bridge.token}`,
    },
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(130_000),
  });
  const payload = (await response.json()) as { text?: string; error?: string };
  if (!response.ok || payload.error) {
    throw new Error(payload.error || `Muse Web falhou com HTTP ${response.status}.`);
  }
  return payload.text ?? "";
}

function buildCatalog(): ProviderCatalog {
  return {
    models: [
      {
        id: "muse-web-default",
        label: "Muse (muse.ai)",
        description: "Sessão web autenticada em muse.ai via navegador da Luna",
        isDefault: true,
      },
    ],
    defaultModel: "muse-web-default",
    modes: [],
  };
}

function extractPromptText(prompt: ProviderPrompt, systemPrompt?: string): string {
  const body =
    prompt.input.type === "message"
      ? prompt.input.content
          .filter((part): part is Extract<typeof part, { type: "text" }> => part.type === "text")
          .map((part) => part.text)
          .join("\n")
          .trim()
      : `/${prompt.input.name} ${prompt.input.arguments}`.trim();
  if (systemPrompt?.trim()) {
    return `${systemPrompt.trim()}\n\n${body}`;
  }
  return body;
}

function createConnection(negotiated: readonly string[]): ProviderConnection {
  const listeners = new Set<(event: ProviderEvent) => void>();
  const sessions = new Map<string, { cwd: string; systemPrompt?: string; firstTurn: boolean }>();
  let closed = false;

  const emit = (event: ProviderEvent): void => {
    if (closed) return;
    for (const listener of listeners) {
      listener(event);
    }
  };

  const dispatch = async (input: ProviderInput): Promise<void> => {
    if (input.type === "catalog") {
      emit({ type: "catalog", requestId: input.requestId, catalog: buildCatalog() });
      return;
    }

    if (input.type === "session.open") {
      sessions.set(input.sessionId, {
        cwd: input.config.cwd,
        systemPrompt: input.config.systemPrompt,
        firstTurn: true,
      });
      emit({
        type: "session.opened",
        requestId: input.requestId,
        sessionId: input.sessionId,
        cwd: input.config.cwd,
        restoration: "core",
        capabilities: negotiated,
        persistence: { version: 1, data: { sessionId: input.sessionId } },
      });
      emit({
        type: "session.ready",
        requestId: input.requestId,
        sessionId: input.sessionId,
      });
      return;
    }

    if (input.type === "session.configure") {
      emit({ type: "request.completed", requestId: input.requestId });
      return;
    }

    if (input.type === "session.prompt") {
      const sessionState = sessions.get(input.sessionId);
      if (!sessionState) {
        throw new Error(`Sessão Muse Web não aberta: ${input.sessionId}`);
      }
      const turnId = randomUUID();
      const promptText = extractPromptText(
        input.prompt,
        sessionState.firstTurn ? sessionState.systemPrompt : undefined,
      );
      sessionState.firstTurn = false;

      emit({
        type: "session.prompt_result",
        sessionId: input.sessionId,
        clientMessageId: input.prompt.clientMessageId,
        result: { type: "turn", turnId },
      });
      emit({
        type: "session.turn",
        sessionId: input.sessionId,
        turnId,
        state: "started",
      });

      try {
        const replyText = await sendBridgePrompt(promptText);
        emit({
          type: "timeline.item",
          sessionId: input.sessionId,
          item: {
            type: "assistant_message",
            id: randomUUID(),
            text: replyText || "(Sem resposta de muse.ai)",
          },
        });
        emit({
          type: "session.turn",
          sessionId: input.sessionId,
          turnId,
          state: "completed",
        });
      } catch (error) {
        emit({
          type: "session.turn",
          sessionId: input.sessionId,
          turnId,
          state: "failed",
          error: { message: error instanceof Error ? error.message : String(error) },
        });
      }
      return;
    }

    if ("requestId" in input && typeof input.requestId === "string") {
      emit({ type: "request.completed", requestId: input.requestId });
    }
  };

  return {
    version: 1,
    capabilities: negotiated,
    async send(input) {
      if (closed) return;
      void dispatch(input).catch((error: unknown) => {
        if ("requestId" in input && typeof input.requestId === "string") {
          emit({
            type: "request.failed",
            requestId: input.requestId,
            error: { message: error instanceof Error ? error.message : String(error) },
          });
        }
      });
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async close() {
      closed = true;
      sessions.clear();
      listeners.clear();
    },
  };
}

export function createMuseWebProvider(): ProviderRegistration {
  return {
    id: "muse-web",
    label: "Muse Web",
    description: "Usa muse.ai autenticado no navegador da Luna (sem CLI)",
    icon: "icon.svg",
    docsUrl: "https://muse.ai",
    async status(): Promise<ProviderStatus> {
      return fetchBridgeStatus();
    },
    async connect(request) {
      return createConnection(
        negotiateProviderCapabilities(request.capabilities, SUPPORTED_CAPABILITIES),
      );
    },
  };
}

/** Registers the Muse Web provider backed by Electron's `persist:muse` session. */
export default function contribute(server: Pick<PluginServerContext, "registerProvider">) {
  server.registerProvider(createMuseWebProvider());
  return () => {};
}
