import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import type {
  ProviderInstallation,
  ProviderInstallationInspection,
  ProviderInstallationOperationKind,
  ProviderInstallationUpdate,
  ProviderInstallationUpdateCheck,
  ProviderInstallationUpdateCleared,
  ProviderInstallationUpdateProgress,
} from "@getluna/protocol/messages";
import {
  ProviderInspectionSchema,
  ProviderUpdateCheckSchema,
  ProviderUpdateReportSchema,
  ProviderUpdateResultSchema,
  type ProviderUpdateResult,
} from "@getluna/plugin/server/provider";
import type {
  AgentClient,
  AgentClientInstallationContext,
  AgentClientUpdateContext,
  AgentProvider,
} from "../agent-sdk-types.js";
import { ProviderUpdateOperation } from "./provider-update-operation.js";
import { planInstall, type InstallPlan } from "./install-plan.js";
import { runUpdateCommand, withWindowsSystemPathFirst } from "../providers/update-command.js";
import { createProviderEnvSpec } from "../provider-launch-config.js";

// The first run of a fresh install is slow (the OS scans the new binary), so a check can miss its
// deadline once. A few spaced checks tell that apart from a CLI that is really not there.
const INSTALL_CONFIRM_ATTEMPTS = 3;
const INSTALL_CONFIRM_DELAY_MS = 2_000;
const DEFAULT_INSPECT_TIMEOUT_MS = 20_000;
const DEFAULT_INSPECT_CACHE_MS = 30_000;
// Below the plugin RPC timeout, so a slow plugin check reports this deadline.
const DEFAULT_UPDATE_CHECK_TIMEOUT_MS = 25_000;
const DEFAULT_UPDATE_CHECK_CACHE_MS = 60 * 60_000;
/** Characters of updater output kept per update; older output is dropped first. */
export const DEFAULT_UPDATE_OUTPUT_LIMIT = 64 * 1024;

export interface ProviderInstallationsOptions {
  logger: Logger;
  /** The current client for a configured provider, or null when the provider is unknown. */
  resolveClient(provider: AgentProvider): AgentClient | null;
  inspectTimeoutMs?: number;
  inspectCacheMs?: number;
  updateCheckTimeoutMs?: number;
  /** How long a conclusive update check is reused. Failed checks use `inspectCacheMs`. */
  updateCheckCacheMs?: number;
  /** Rediscovers the provider after a successful update. A failure is logged, not reported. */
  refreshProvider?(provider: AgentProvider): Promise<void>;
  updateOutputLimit?: number;
  now?: () => number;
  /** The system the installer runs on. Defaults to this one. */
  platform?: NodeJS.Platform;
  /** The environment installs read `LUNA_HOME` and `SystemRoot` from. Defaults to the daemon's. */
  env?: NodeJS.ProcessEnv;
  /** Pause between the checks that follow an install. Defaults to 2s. */
  installConfirmDelayMs?: number;
  /** Runs an install plan and reports its output. Defaults to spawning the plan's command. */
  runInstall?(plan: InstallPlan, context: AgentClientUpdateContext): Promise<ProviderUpdateResult>;
}

/** What an update observer hears, shaped as the message the session forwards to its clients. */
export type ProviderUpdateEvent =
  | { type: "provider.installation.update.progress"; payload: ProviderInstallationUpdateProgress }
  | { type: "provider.installation.update.cleared"; payload: ProviderInstallationUpdateCleared };

export type ProviderUpdateListener = (event: ProviderUpdateEvent) => void;

export interface InspectProviderInstallationOptions {
  /** Skip the settled-result cache. Joins a call that is already running. */
  refresh?: boolean;
}

/** A wire result: the provider's answer, or the `failed` value when the call threw or timed out. */
interface ProviderCallResult {
  status: string;
}

interface ProviderCall<T extends ProviderCallResult> {
  name: string;
  /** A cached result is reused only for the same key. */
  key?: string;
  /** Validates the provider's answer; throws when it breaks the contract. */
  parse(value: unknown): T;
  timeoutMs: number;
  /** How long a settled result is reused. */
  cacheMs(result: T): number;
  run(context: AgentClientInstallationContext): Promise<unknown>;
  failed(message: string): T;
}

interface CachedRead<T> {
  key: string | undefined;
  promise: Promise<T>;
  settledAt: number | null;
  cacheMs: number;
}

/**
 * Calls provider installation callbacks for every provider, built-in or plugin, through
 * `AgentClient.installation`. Owns deadlines, in-flight sharing and result caching. Results are
 * keyed by client, so a provider configuration change, which replaces the client, starts fresh.
 * An update check first reads the inspection and passes its version to the provider, so the
 * installed version never waits on an update check.
 */
export class ProviderInstallations {
  private readonly logger: Logger;
  private readonly resolveClient: ProviderInstallationsOptions["resolveClient"];
  private readonly inspectTimeoutMs: number;
  private readonly inspectCacheMs: number;
  private readonly updateCheckTimeoutMs: number;
  private readonly updateCheckCacheMs: number;
  private readonly refreshProvider: ProviderInstallationsOptions["refreshProvider"];
  private readonly updateOutputLimit: number;
  private readonly now: () => number;
  private readonly platform: NodeJS.Platform;
  private readonly installConfirmDelayMs: number;
  private readonly env: NodeJS.ProcessEnv;
  private readonly runInstall: NonNullable<ProviderInstallationsOptions["runInstall"]>;
  private readonly updates = new Map<AgentProvider, ProviderUpdateOperation>();
  private readonly updateListeners = new Map<AgentProvider, Set<ProviderUpdateListener>>();
  private readonly runningUpdates = new Set<AbortController>();
  private readonly inspections = new WeakMap<
    AgentClient,
    CachedRead<ProviderInstallationInspection>
  >();
  private readonly updateChecks = new WeakMap<
    AgentClient,
    CachedRead<ProviderInstallationUpdateCheck>
  >();

  constructor(options: ProviderInstallationsOptions) {
    this.logger = options.logger;
    this.resolveClient = options.resolveClient;
    this.inspectTimeoutMs = options.inspectTimeoutMs ?? DEFAULT_INSPECT_TIMEOUT_MS;
    this.inspectCacheMs = options.inspectCacheMs ?? DEFAULT_INSPECT_CACHE_MS;
    this.updateCheckTimeoutMs = options.updateCheckTimeoutMs ?? DEFAULT_UPDATE_CHECK_TIMEOUT_MS;
    this.updateCheckCacheMs = options.updateCheckCacheMs ?? DEFAULT_UPDATE_CHECK_CACHE_MS;
    this.refreshProvider = options.refreshProvider;
    this.updateOutputLimit = options.updateOutputLimit ?? DEFAULT_UPDATE_OUTPUT_LIMIT;
    this.now = options.now ?? Date.now;
    this.platform = options.platform ?? process.platform;
    this.installConfirmDelayMs = options.installConfirmDelayMs ?? INSTALL_CONFIRM_DELAY_MS;
    this.env = options.env ?? process.env;
    this.runInstall = options.runInstall ?? runInstallPlan(this.platform, this.env);
  }

  /** Links and installed state, or null when the provider declares no installation contract. */
  async inspect(
    provider: AgentProvider,
    options: InspectProviderInstallationOptions = {},
  ): Promise<ProviderInstallation | null> {
    const client = this.requireClient(provider);
    const installation = client.installation;
    if (!installation) return null;
    const result: ProviderInstallation = {};
    if (installation.installUrl) result.installUrl = installation.installUrl;
    if (installation.updateUrl) result.updateUrl = installation.updateUrl;
    if (installation.update) result.canUpdate = true;
    const plan = this.installPlan(provider, installation);
    if (plan) result.install = { command: plan.line, host: plan.host };
    const inspection = await this.readInspection(provider, client, options);
    if (inspection) result.inspection = inspection;
    return result;
  }

  /**
   * Whether a newer version is available, as the provider reports it, or null when the provider
   * cannot check. A check that throws or misses its deadline is reported as `error`.
   */
  async checkForUpdates(
    provider: AgentProvider,
    options: InspectProviderInstallationOptions = {},
  ): Promise<ProviderInstallationUpdateCheck | null> {
    const client = this.requireClient(provider);
    const installation = client.installation;
    const checkForUpdates = installation?.checkForUpdates;
    if (!installation || !checkForUpdates) return null;
    // The provider compares the version the inspection reported, so a cached answer holds only
    // while the inspection still reports that version.
    const inspection = await this.readInspection(provider, client, options);
    if (inspection?.status === "not_installed")
      return { status: "unknown", message: "Not installed" };
    if (inspection?.status === "error") return { status: "error", message: inspection.message };
    const installedVersion = inspection?.version;
    return this.read(provider, client, this.updateChecks, options, {
      name: "update check",
      key: installedVersion,
      parse: (value) => ProviderUpdateCheckSchema.parse(value),
      timeoutMs: this.updateCheckTimeoutMs,
      // Inconclusive answers are retried soon; a conclusive one holds for the long cache.
      cacheMs: (result) =>
        result.status === "current" || result.status === "available"
          ? this.updateCheckCacheMs
          : this.inspectCacheMs,
      run: (context) => checkForUpdates.call(installation, { ...context, installedVersion }),
      failed: (message) => ({ status: "error" as const, message }),
    });
  }

  /**
   * Starts the provider's update, or returns the one already running. The update runs until the
   * provider settles it, independent of any client; only `close` aborts it. Throws when the
   * provider declares no `update`.
   */
  update(provider: AgentProvider): ProviderInstallationUpdate {
    const running = this.updates.get(provider);
    if (running?.running) return running.snapshot();
    const client = this.requireClient(provider);
    const installation = client.installation;
    const update = installation?.update;
    if (!installation || !update) throw new Error(`Provider ${provider} cannot update itself`);
    return this.start(provider, client, "update", (context) => update.call(installation, context));
  }

  /**
   * Starts installing the provider's CLI from its vendor's installer, or returns the operation
   * already running. An install and an update never run together for one provider. The install
   * succeeds only when the CLI is found afterwards. Throws when the provider declares no `install`
   * for this system.
   */
  install(provider: AgentProvider): ProviderInstallationUpdate {
    const running = this.updates.get(provider);
    if (running?.running) return running.snapshot();
    const client = this.requireClient(provider);
    const installation = client.installation;
    const plan = installation && this.installPlan(provider, installation);
    // Without `inspect` the install could not be confirmed, so the installer is not run at all.
    if (!installation?.inspect || !plan) {
      throw new Error(`Provider ${provider} cannot be installed by Luna`);
    }
    return this.start(provider, client, "install", async (context) => {
      this.inspections.delete(client);
      const before = await this.readInspection(provider, client, { refresh: true });
      if (before?.status === "installed") {
        return { status: "succeeded", message: "The CLI is already installed." };
      }
      const result = await this.runInstall(plan, context);
      if (result.status !== "succeeded") return result;
      return this.confirmInstalled(provider, client, result);
    });
  }

  private installPlan(provider: AgentProvider, installation: AgentClient["installation"]) {
    return installation?.install
      ? planInstall({
          provider,
          spec: installation.install,
          platform: this.platform,
          env: this.env,
        })
      : null;
  }

  /** The installer exiting 0 is not proof: the provider must now report the CLI as installed. */
  private async confirmInstalled(
    provider: AgentProvider,
    client: AgentClient,
    result: ProviderUpdateResult,
  ): Promise<ProviderUpdateResult> {
    for (let attempt = 1; attempt <= INSTALL_CONFIRM_ATTEMPTS; attempt += 1) {
      this.inspections.delete(client);
      const inspection = await this.readInspection(provider, client, { refresh: true });
      if (inspection?.status === "installed") return result;
      if (attempt < INSTALL_CONFIRM_ATTEMPTS) await delay(this.installConfirmDelayMs);
    }
    return {
      status: "failed",
      message:
        "The installer finished, but Luna could not confirm the CLI afterwards. Check again from the provider page, or open the install guide.",
    };
  }

  private start(
    provider: AgentProvider,
    client: AgentClient,
    kind: ProviderInstallationOperationKind,
    run: (context: AgentClientUpdateContext) => Promise<unknown>,
  ): ProviderInstallationUpdate {
    const operation = new ProviderUpdateOperation({
      id: randomUUID(),
      kind,
      provider,
      startedAt: this.timestamp(),
      outputLimit: this.updateOutputLimit,
      publish: (progress) =>
        this.publishUpdate(provider, {
          type: "provider.installation.update.progress",
          payload: progress,
        }),
    });
    this.updates.set(provider, operation);
    void this.runUpdate(provider, client, operation, run);
    return operation.snapshot();
  }

  /**
   * The latest update of the provider since the daemon started, or null. A failed update stays
   * until the next refresh of the provider's installation or update check.
   */
  getUpdate(provider: AgentProvider): ProviderInstallationUpdate | null {
    return this.updates.get(provider)?.snapshot() ?? null;
  }

  /**
   * Calls `listener` when an update of the provider starts, reports output or settles, and when
   * a refresh drops a failed update.
   */
  observeUpdates(provider: AgentProvider, listener: ProviderUpdateListener): () => void {
    let listeners = this.updateListeners.get(provider);
    if (!listeners) {
      listeners = new Set();
      this.updateListeners.set(provider, listeners);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.updateListeners.delete(provider);
    };
  }

  private publishUpdate(provider: AgentProvider, event: ProviderUpdateEvent): void {
    for (const listener of this.updateListeners.get(provider) ?? []) listener(event);
  }

  /** Aborts running updates. Each settles as failed with the provider's answer to the abort. */
  close(): void {
    for (const controller of this.runningUpdates)
      controller.abort(new Error("The daemon is stopping"));
  }

  /**
   * The provider's inspection, or undefined when it declares no `inspect`. A refresh also drops
   * a failed update, so the provider's own state replaces it; a running update is kept.
   */
  private readInspection(
    provider: AgentProvider,
    client: AgentClient,
    options: InspectProviderInstallationOptions,
  ): Promise<ProviderInstallationInspection> | undefined {
    const failed = this.updates.get(provider)?.snapshot().operation;
    if (options.refresh && failed?.status === "failed") {
      this.updates.delete(provider);
      this.publishUpdate(provider, {
        type: "provider.installation.update.cleared",
        payload: { provider, operationId: failed.id },
      });
    }
    const installation = client.installation;
    const inspect = installation?.inspect;
    if (!installation || !inspect) return undefined;
    return this.read(provider, client, this.inspections, options, {
      name: "inspect",
      parse: (value) => ProviderInspectionSchema.parse(value),
      timeoutMs: this.inspectTimeoutMs,
      cacheMs: () => this.inspectCacheMs,
      run: (context) => inspect.call(installation, context),
      failed: (message) => ({ status: "error" as const, message }),
    });
  }

  private async runUpdate(
    provider: AgentProvider,
    client: AgentClient,
    operation: ProviderUpdateOperation,
    run: (context: AgentClientUpdateContext) => Promise<unknown>,
  ): Promise<void> {
    const controller = new AbortController();
    this.runningUpdates.add(controller);
    let result: ProviderUpdateResult;
    try {
      const answer = await run({
        signal: controller.signal,
        report: (event) => {
          const parsed = ProviderUpdateReportSchema.safeParse(event);
          if (parsed.success) operation.append(parsed.data);
          else this.logger.warn({ provider }, "Ignored invalid provider update output");
        },
      });
      result = ProviderUpdateResultSchema.parse(answer);
    } catch (error) {
      this.logger.warn({ err: error, provider }, "Provider update failed");
      result = {
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      };
    } finally {
      this.runningUpdates.delete(controller);
    }
    if (result.status === "succeeded") {
      // The installed version and update state are now stale; read them again on next request.
      this.inspections.delete(client);
      this.updateChecks.delete(client);
    }
    operation.settle(result, this.timestamp());
    if (result.status === "succeeded" && this.refreshProvider) {
      await this.refreshProvider(provider).catch((error: unknown) => {
        this.logger.warn({ err: error, provider }, "Provider refresh after update failed");
      });
    }
  }

  private timestamp(): string {
    return new Date(this.now()).toISOString();
  }

  private requireClient(provider: AgentProvider): AgentClient {
    const client = this.resolveClient(provider);
    if (!client) throw new Error(`Provider ${provider} is not configured`);
    return client;
  }

  private read<T extends ProviderCallResult>(
    provider: AgentProvider,
    client: AgentClient,
    cache: WeakMap<AgentClient, CachedRead<T>>,
    options: InspectProviderInstallationOptions,
    call: ProviderCall<T>,
  ): Promise<T> {
    const existing = cache.get(client);
    if (
      existing &&
      existing.key === call.key &&
      (existing.settledAt === null || (!options.refresh && this.isFresh(existing)))
    ) {
      return existing.promise;
    }
    // invoke settles asynchronously, after `read` is initialized.
    const promise = this.invoke(provider, call).then((result) => {
      read.settledAt = this.now();
      read.cacheMs = call.cacheMs(result);
      return result;
    });
    const read: CachedRead<T> = { key: call.key, promise, settledAt: null, cacheMs: 0 };
    cache.set(client, read);
    return read.promise;
  }

  private isFresh(read: CachedRead<unknown>): boolean {
    return read.settledAt !== null && this.now() - read.settledAt < read.cacheMs;
  }

  private async invoke<T extends ProviderCallResult>(
    provider: AgentProvider,
    call: ProviderCall<T>,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`Timed out after ${call.timeoutMs}ms`);
        reject(error);
        controller.abort(error);
      }, call.timeoutMs);
    });
    try {
      const result = await Promise.race([call.run({ signal: controller.signal }), deadline]);
      return call.parse(result);
    } catch (error) {
      this.logger.warn({ err: error, provider }, `Provider installation ${call.name} failed`);
      return call.failed(error instanceof Error ? error.message : String(error));
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Spawns the plan's command with Luna's environment and the vendor's installer variables. */
function runInstallPlan(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): NonNullable<ProviderInstallationsOptions["runInstall"]> {
  return (plan, context) => {
    const spec = withWindowsSystemPathFirst(createProviderEnvSpec({ overlays: [plan.env] }), {
      platform,
      env,
    });
    return runUpdateCommand(
      {
        command: plan.command,
        args: plan.args,
        env: spec,
        successMessage: "Installed",
      },
      context,
    );
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
