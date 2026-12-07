import { BuiltinPluginLoader } from "../plugins/builtin/index.js";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, rm } from "node:fs/promises";

import pino from "pino";
import {
  createLunaDaemon,
  type LunaDaemonConfig,
  type LunaOpenAIConfig,
  type LunaSpeechConfig,
} from "../bootstrap.js";
import type { AgentClient, AgentProvider } from "../agent/agent-sdk-types.js";
import { createTestAgentClients } from "./fake-agent-client.js";
import type { AgentProfile } from "@getluna/protocol/messages";
import type { TailscaleNetwork } from "../listeners.js";

interface TestLunaDaemonOptions {
  daemonVersion?: string;
  desktopManaged?: boolean;
  downloadTokenTtlMs?: number;
  corsAllowedOrigins?: string[];
  hostnames?: LunaDaemonConfig["hostnames"];
  listen?: string;
  listenPort?: number;
  getTailscaleNetwork?: () => TailscaleNetwork;
  logger?: Parameters<typeof createLunaDaemon>[1];
  mcpEnabled?: boolean;
  mcpDebug?: boolean;
  isDev?: boolean;
  daemonStatusRpcCapability?: boolean;
  agentClients?: Partial<Record<AgentProvider, AgentClient>>;
  providerOverrides?: LunaDaemonConfig["providerOverrides"];
  providerCatalogRefreshTimeoutMs?: LunaDaemonConfig["providerCatalogRefreshTimeoutMs"];
  lunaHomeRoot?: string;
  staticDir?: string;
  cleanup?: boolean;
  openai?: LunaOpenAIConfig;
  // localModelsDir defaults to the local provider's modelsDir, then to a dir under lunaHome.
  speech?: Omit<LunaSpeechConfig, "localModelsDir"> & { localModelsDir?: string };
  voiceLlmProvider?: LunaDaemonConfig["voiceLlmProvider"];
  voiceLlmProviderExplicit?: boolean;
  voiceLlmModel?: string | null;
  dictationFinalTimeoutMs?: number;
  auth?: LunaDaemonConfig["auth"];
  webUi?: LunaDaemonConfig["webUi"];
  trustedProxies?: LunaDaemonConfig["trustedProxies"];
  agentProfiles?: AgentProfile[];
  autoArchiveAfterMerge?: boolean;
  resumeOnStartup?: boolean;
  resumePrompt?: string;
  pluginsEnabled?: LunaDaemonConfig["pluginsEnabled"];
  pluginRegistryUrl?: LunaDaemonConfig["pluginRegistryUrl"];
  builtinPlugins?: BuiltinPluginLoader;
  lazyTerminalWorker?: boolean;
  plugins?: LunaDaemonConfig["plugins"];
}

export interface TestLunaDaemon {
  config: LunaDaemonConfig;
  daemon: Awaited<ReturnType<typeof createLunaDaemon>>;
  port: number;
  lunaHome: string;
  staticDir: string;
  close: () => Promise<void>;
}

const TEST_DAEMON_START_TIMEOUT_MS = 20_000;

async function startDaemonWithTimeout(
  daemon: Awaited<ReturnType<typeof createLunaDaemon>>,
  timeoutMs: number,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timeoutHandle = setTimeout(() => {
      const timeoutError = new Error(
        `Timed out starting test daemon after ${timeoutMs}ms`,
      ) as Error & { code?: string };
      timeoutError.code = "TEST_DAEMON_START_TIMEOUT";
      reject(timeoutError);
    }, timeoutMs);

    daemon.start().then(
      () => {
        clearTimeout(timeoutHandle);
        resolve();
        return;
      },
      (error) => {
        clearTimeout(timeoutHandle);
        reject(error);
      },
    );
  });
}

export async function createTestLunaDaemon(
  options: TestLunaDaemonOptions = {},
): Promise<TestLunaDaemon> {
  const maxAttempts = 8;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const { config, lunaHomeRoot, lunaHome, staticDir, createdDirs } =
      await prepareTestDaemonConfig(options);
    const logger = options.logger ?? pino({ level: "silent" });
    const daemon = await createLunaDaemon(config, logger, {
      getTailscaleNetwork: options.getTailscaleNetwork,
      builtinPlugins: options.builtinPlugins ?? new BuiltinPluginLoader(undefined, []),
      lazyTerminalWorker: options.lazyTerminalWorker ?? true,
      serverFeatureOverrides: {
        daemonStatusRpc: options.daemonStatusRpcCapability,
      },
    });
    try {
      await startDaemonWithTimeout(daemon, TEST_DAEMON_START_TIMEOUT_MS);
      const listenTarget = daemon.getListenTarget();
      if (!listenTarget || listenTarget.type !== "tcp") {
        throw new Error("Test daemon did not expose a bound TCP listen target");
      }

      const close = async (): Promise<void> => {
        await daemon.stop().catch(() => undefined);
        await daemon.agentManager.flush().catch(() => undefined);
        if (options.cleanup ?? true) {
          await new Promise((r) => setTimeout(r, 50));
          await removeDirs([lunaHomeRoot, staticDir]);
        }
      };

      return {
        config,
        daemon,
        port: listenTarget.port,
        lunaHome,
        staticDir,
        close,
      };
    } catch (error) {
      lastError = error;
      await daemon.stop().catch(() => undefined);
      // A failed attempt removes only what it created: a caller-supplied home keeps its serverId.
      await removeDirs(createdDirs);

      if (
        (!isAddressInUseError(error) && !isStartupTimeoutError(error)) ||
        attempt === maxAttempts - 1
      ) {
        throw error;
      }
    }
  }

  throw lastError ?? new Error("Failed to start test daemon");
}

interface PreparedTestDaemonConfig {
  config: LunaDaemonConfig;
  lunaHomeRoot: string;
  lunaHome: string;
  staticDir: string;
  createdDirs: string[];
}

async function removeDirs(dirs: string[]): Promise<void> {
  await Promise.all(
    dirs.map((dir) => rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })),
  );
}

async function createTempDir(prefix: string, createdDirs: string[]): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  createdDirs.push(dir);
  return dir;
}

async function prepareTestDaemonConfig(
  options: TestLunaDaemonOptions,
): Promise<PreparedTestDaemonConfig> {
  const createdDirs: string[] = [];
  const lunaHomeRoot = options.lunaHomeRoot ?? (await createTempDir("luna-home-", createdDirs));
  const lunaHome = path.join(lunaHomeRoot, ".luna");
  await mkdir(lunaHome, { recursive: true });
  const staticDir = options.staticDir ?? (await createTempDir("luna-static-", createdDirs));
  const listenHost = options.listen ?? "127.0.0.1";
  const listenPort = options.listenPort ?? 0;
  const config: LunaDaemonConfig = {
    listen: `${listenHost}:${listenPort}`,
    lunaHome,
    daemonVersion: options.daemonVersion,
    desktopManaged: options.desktopManaged,
    corsAllowedOrigins: options.corsAllowedOrigins ?? [],
    hostnames: options.hostnames ?? true,
    mcpEnabled: options.mcpEnabled ?? true,
    staticDir,
    mcpDebug: options.mcpDebug ?? false,
    isDev: options.isDev,
    agentClients: options.agentClients ?? createTestAgentClients(),
    providerOverrides: options.providerOverrides,
    providerCatalogRefreshTimeoutMs: options.providerCatalogRefreshTimeoutMs,
    agentStoragePath: path.join(lunaHome, "agents"),
    appBaseUrl: "https://app.luna.sh",
    auth: options.auth,
    webUi: options.webUi,
    trustedProxies: options.trustedProxies,
    openai: options.openai,
    speech: options.speech
      ? {
          ...options.speech,
          localModelsDir:
            options.speech.localModelsDir ??
            options.speech.local?.modelsDir ??
            path.join(lunaHome, "models", "local-speech"),
        }
      : undefined,
    voiceLlmProvider: options.voiceLlmProvider ?? null,
    voiceLlmProviderExplicit: options.voiceLlmProviderExplicit ?? false,
    voiceLlmModel: options.voiceLlmModel ?? null,
    dictationFinalTimeoutMs: options.dictationFinalTimeoutMs,
    downloadTokenTtlMs: options.downloadTokenTtlMs,
    agentProfiles: options.agentProfiles,
    autoArchiveAfterMerge: options.autoArchiveAfterMerge,
    resumeOnStartup: options.resumeOnStartup,
    resumePrompt: options.resumePrompt,
    pluginsEnabled: options.pluginsEnabled,
    plugins: options.plugins,
    pluginRegistryUrl: options.pluginRegistryUrl,
  };
  return { config, lunaHomeRoot, lunaHome, staticDir, createdDirs };
}

function isAddressInUseError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const record = error as { code?: string };
  return record.code === "EADDRINUSE";
}

function isStartupTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const record = error as { code?: string };
  return record.code === "TEST_DAEMON_START_TIMEOUT";
}
