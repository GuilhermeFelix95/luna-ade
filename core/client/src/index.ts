import { workspaceLabelKey } from "@getluna/protocol/workspace-labels";
export type { TerminalReplayEvent, TerminalStreamEvent } from "./terminal-stream-router.js";
import type { AgentAddress } from "@getluna/protocol/addresses";
import { parentAddressLabels } from "@getluna/protocol/agent-labels";
export type { AgentAddress } from "@getluna/protocol/addresses";
import { createHostActions, type LunaHostActions } from "./hosts/index.js";
export type { LunaHostActions } from "./hosts/index.js";
export type { HostAdd, HostUpdate, HostSummary, HostDirectory } from "@getluna/protocol/hosts";
export type {
  DaemonClientsSnapshot,
  DaemonSessionSummary,
  DaemonSessionTransport,
  HelloClientInfo,
  HelloClientPlatform,
  WSClientType,
} from "@getluna/protocol/daemon-clients";
import type { OwnedSubscription } from "./connection/index.js";
export type { OwnedSubscription, SubscriptionObserver } from "./connection/index.js";
import type { DaemonClientConfig } from "./daemon-client.js";
import type { AgentPermissionResponse, JsonValue } from "@getluna/protocol/agent-types";
import type {
  ActiveTurnBehavior,
  AgentSnapshotPayload,
  CreationSnapshot,
  CreateAgentRequestMessage,
  FetchWorkspacesRequestMessage,
  FetchWorkspacesResponseMessage,
  GetProvidersSnapshotResponseMessage,
  ListAvailableProvidersResponse,
  ListCommandsResponse,
  ListProviderFeaturesRequestMessage,
  ListProviderFeaturesResponseMessage,
  ProviderControlsListRequestMessage,
  ProviderControlsListResponseMessage,
  ListProviderModelsResponseMessage,
  ProjectListRequestMessage,
  ProjectListResponseMessage,
  ListProviderModesResponseMessage,
  MutableDaemonConfig,
  MutableDaemonConfigPatch,
  ProviderDiagnosticResponseMessage,
  ProviderUsageListResponseMessage,
  ProjectPlacementPayload,
  WorkspaceProjectDescriptorPayload,
  RefreshProvidersSnapshotResponseMessage,
  SessionOutboundMessage,
  WorkspaceDescriptorPayload,
  WorkspaceCreateRequest,
} from "@getluna/protocol/messages";
import { DaemonClient, type CreateAgentRequestOptions } from "./daemon-client.js";
export { AgentQueueCollection } from "@getluna/protocol/sync/resources";
export type {
  SyncCollectionDescriptor,
  SyncCursor,
  SyncPageRequest,
  SyncResponseMeta,
  SyncStreamDescriptor,
  SyncUpdatePayload,
} from "@getluna/protocol/sync/descriptor";
export {
  type CollectionState,
  type PersistedSyncState,
  type SyncBackoff,
  type SyncOptimisticHandle,
  type SyncOptimisticOverlay,
  type SyncPersistence,
  type SyncReducer,
  type SyncRequestOptions,
  SyncRpcError,
  type SyncSnapshot,
  type SyncStatus,
  type SyncStore,
  type SyncStoreOptions,
  type SyncStreamStoreOptions,
} from "./sync/index.js";
import {
  createTerminalActions,
  type LunaTerminalActions,
  type LunaWorkspaceTerminalActions,
} from "./terminals/index.js";
export type {
  LunaTerminal,
  LunaTerminalActions,
  LunaTerminalHandle,
  LunaTerminalCreateOptions,
  LunaTerminalListOptions,
  LunaTerminalListResult,
  LunaTerminalCaptureOptions,
  LunaTerminalCaptureResult,
  LunaWorkspaceTerminalActions,
} from "./terminals/index.js";
import type { PluginTimelineItem } from "@getluna/protocol/agent-types";
import type {
  AgentBackgroundWorkItem,
  AgentQueueItem,
  AgentQueueListResult,
  AgentQueuePromoteResult,
  AgentQueueWithdrawResult,
  FetchAgentsEntry,
  FetchAgentsOptions,
  FetchAgentsPageInfo,
  FetchAgentTimelineCursor,
  FetchAgentTimelineDirection,
  FetchAgentTimelinePayload,
  FetchAgentTimelineProjection,
  SendMessageOptions,
  WaitForFinishResult,
} from "./daemon-client.js";

/**
 * Coding turns routinely run for minutes, so the handle waits far longer than
 * the transport's own conservative default.
 */
const DEFAULT_WAIT_FOR_FINISH_MS = 10 * 60_000;

export type ConnectionState =
  | { status: "idle" }
  | { status: "connecting"; attempt: number }
  | { status: "connected" }
  | { status: "disconnected"; reason?: string }
  | { status: "disposed" };

export interface LunaLogger {
  debug(obj: object, msg?: string): void;
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface LunaClientConfig {
  capabilities?: DaemonClientConfig["capabilities"];
  url: string;
  clientId?: string;
  appVersion?: string;
  runtimeGeneration?: number | null;
  password?: string;
  authHeader?: string;
  suppressSendErrors?: boolean;
  logger?: LunaLogger;
  connectTimeoutMs?: number;
  reconnect?: {
    enabled?: boolean;
    baseDelayMs?: number;
    maxDelayMs?: number;
  };
  runtimeMetricsIntervalMs?: number;
  runtimeMetricsWindowMs?: number;
}

export type LunaWorkspace = WorkspaceDescriptorPayload;
export type LunaAgent = AgentSnapshotPayload;
export type LunaAgentListOptions = FetchAgentsOptions;
export type LunaProject = WorkspaceProjectDescriptorPayload;
export type LunaProjectListOptions = Omit<ProjectListRequestMessage, "type" | "requestId"> & {
  requestId?: string;
};
export type LunaProjectListResult = ProjectListResponseMessage["payload"];
export type LunaProjectUpdate = Extract<
  SessionOutboundMessage,
  { type: "project.update" }
>["payload"];
export type LunaProjectUpdateHandler = (update: LunaProjectUpdate) => void;

export interface LunaAgentListResult {
  subscription?: OwnedSubscription<LunaAgentListResult>;
  requestId: string;
  subscriptionId?: string | null;
  entries: FetchAgentsEntry[];
  pageInfo: FetchAgentsPageInfo;
}
export type LunaWorkspaceListOptions = Omit<
  FetchWorkspacesRequestMessage,
  "type" | "requestId"
> & {
  requestId?: string;
};

export interface LunaWorkspaceListResult {
  subscription?: OwnedSubscription<LunaWorkspaceListResult>;
  requestId: string;
  subscriptionId?: string | null;
  entries: LunaWorkspace[];
  pageInfo: FetchWorkspacesResponseMessage["payload"]["pageInfo"];
}

export interface LunaWorkspaceOpenOptions {
  cwd: string;
  requestId?: string;
}

export type LunaWorkspaceCreateOptions = Omit<
  WorkspaceCreateRequest,
  "type" | "requestId" | "agent" | "subscribe"
> & {
  requestId?: string;
  agent?: Omit<
    LunaAgentCreateOptions,
    "worktree" | "git" | "onEvent" | "idempotencyKey" | "requestId"
  >;
  onEvent?: (snapshot: CreationSnapshot) => void;
};

export interface LunaWorkspaceArchiveResult {
  requestId: string;
  workspaceId: string;
  archivedAt: string | null;
  error: string | null;
}

export type LunaWorkspaceUpdate = Extract<
  SessionOutboundMessage,
  { type: "workspace_update" }
>["payload"];

export type LunaWorkspaceUpdateHandler = (update: LunaWorkspaceUpdate) => void;

export interface LunaWorkspaceHandle {
  readonly id: string;
  readonly projectId: string | null;
  readonly directory: string | null;
  readonly name: string | null;
  readonly status: LunaWorkspace["status"] | null;
  /** Data plugins stored on the workspace. Luna never reads a key. */
  readonly metadata: NonNullable<LunaWorkspace["metadata"]> | null;
  readonly agents: {
    create(options: LunaWorkspaceAgentCreateOptions): Promise<LunaAgentHandle>;
  };
  readonly terminals: LunaWorkspaceTerminalActions;
  current(): LunaWorkspace | null;
  refresh(options?: { requestId?: string }): Promise<LunaWorkspace | null>;
  setTitle(title: string | null, requestId?: string): Promise<{ title: string | null }>;
  /** Top-level keys replace; `null` removes the key. Needs a host with `entityMetadata`. */
  setMetadata(patch: Record<string, JsonValue>): Promise<void>;
  setPinned(pinned: boolean): Promise<{ pinnedAt: string | null }>;
  setLabel(name: string, options: { assigned: boolean }): Promise<{ labels: string[] }>;
  setBaseBranch(options: {
    baseRef: string;
    requestId?: string;
  }): Promise<{ baseRef: string | null }>;
  archive(requestId?: string): Promise<LunaWorkspaceArchiveResult>;
  /**
   * Subscribes to already-emitted daemon workspace_update events for this id.
   * This returns a local unsubscribe function; it does not own app cache state or
   * send a daemon unsubscribe RPC. Call `workspaces.list({ subscribe: {} })` when
   * the daemon should start streaming workspace directory updates.
   */
  subscribe(handler: (update: LunaWorkspaceUpdate) => void): () => void;
}

export interface LunaProjectActions {
  list(options?: LunaProjectListOptions): Promise<LunaProjectListResult>;
  subscribe(handler: LunaProjectUpdateHandler): () => void;
}

export interface LunaWorkspaceActions {
  list(options: LunaWorkspaceListOptions & { subscribe: {} }): Promise<
    LunaWorkspaceListResult & {
      subscriptionId: string;
      subscription: OwnedSubscription<LunaWorkspaceListResult>;
    }
  >;
  list(options?: LunaWorkspaceListOptions): Promise<LunaWorkspaceListResult>;
  ref(workspace: string | LunaWorkspace): LunaWorkspaceHandle;
  open(
    input: string | LunaWorkspaceOpenOptions,
    requestId?: string,
  ): Promise<LunaWorkspaceHandle>;
  create(options: LunaWorkspaceCreateOptions): Promise<LunaWorkspaceHandle>;
  archive(
    workspace: string | LunaWorkspaceHandle,
    requestId?: string,
  ): Promise<LunaWorkspaceArchiveResult>;
  /**
   * Local event subscription over the low-level driver's workspace_update stream.
   * The returned function only removes this SDK listener.
   */
  subscribe(handler: LunaWorkspaceUpdateHandler): () => void;
}

type LunaAgentSessionConfig = CreateAgentRequestMessage["config"];
export type LunaAgentProvider = LunaAgentSessionConfig["provider"];

export type LunaProviderFeatureValues = Record<string, unknown>;

export interface LunaAgentConfig {
  /** Provider and model in `provider/model` format. */
  provider: string;
  modeId?: LunaAgentSessionConfig["modeId"];
  thinkingOptionId?: LunaAgentSessionConfig["thinkingOptionId"];
  /** @deprecated Put these in `options`; they are folded into it on send. */
  featureValues?: LunaProviderFeatureValues;
  /**
   * JSON-safe provider settings, validated by the selected provider. They include the settings the
   * provider offers a composer control for, such as `service_tier` or `fast_mode`.
   */
  options?: LunaAgentSessionConfig["providerOptions"];
  systemPrompt?: LunaAgentSessionConfig["systemPrompt"];
  toolPolicy?: LunaAgentSessionConfig["toolPolicy"];
  mcpServers?: LunaAgentSessionConfig["mcpServers"];
}

export interface LunaAgentCreateOptions {
  idempotencyKey?: string;
  agentId?: string;
  onEvent?: (snapshot: CreationSnapshot) => void;
  config: LunaAgentConfig;
  cwd: string;
  parent?: string | AgentAddress | LunaAgentHandle;
  title?: LunaAgentSessionConfig["title"];
  env?: CreateAgentRequestMessage["env"];
  prompt?: string;
  clientMessageId?: string;
  outputSchema?: Record<string, unknown>;
  images?: CreateAgentRequestMessage["images"];
  attachments?: CreateAgentRequestMessage["attachments"];
  git?: CreateAgentRequestMessage["git"];
  worktree?: CreateAgentRequestMessage["worktree"];
  autoArchive?: CreateAgentRequestMessage["autoArchive"];
  /**
   * Creates a background agent: hidden from default lists, tabs, the parent's subagent track
   * and notifications, and still addressable by id. A workspace this call creates is
   * background too. With a parent and no value, the parent's own background applies.
   */
  background?: CreateAgentRequestMessage["background"];
  requestId?: string;
  labels?: Record<string, string>;
  /** Data plugins store on the agent: JSON values under keys such as `"linear.issue"`. */
  metadata?: CreateAgentRequestMessage["metadata"];
}

export type LunaWorkspaceAgentCreateOptions = Omit<LunaAgentCreateOptions, "cwd">;

export interface LunaAgentRefetchResult {
  agent: LunaAgent;
  project: ProjectPlacementPayload | null;
}

export interface LunaAgentTimelineRefetchOptions {
  direction?: FetchAgentTimelineDirection;
  cursor?: FetchAgentTimelineCursor;
  limit?: number;
  projection?: FetchAgentTimelineProjection;
  /**
   * Extends a `tail` or `before` page back to the start of the oldest turn it touches, so
   * `{ direction: "tail", limit: 1, wholeTurns: true }` returns the latest turn.
   */
  wholeTurns?: boolean;
  requestId?: string;
}

export type LunaAgentSendOptions = SendMessageOptions;

export interface LunaAgentRunOptions extends LunaAgentSendOptions {
  timeoutMs?: number;
}

export type LunaAgentRunResult = WaitForFinishResult;
export type LunaAgentPermissionResponse = AgentPermissionResponse;

export interface LunaAgentRespondToPermissionOptions {
  requestId: string;
  response: LunaAgentPermissionResponse;
}

export interface LunaAgentCommandsOptions {
  requestId?: string;
}

export type LunaAgentCommandsResult = ListCommandsResponse["payload"];

export type LunaAgentUpdate = Extract<SessionOutboundMessage, { type: "agent_update" }>["payload"];

export type LunaAgentStream = Extract<SessionOutboundMessage, { type: "agent_stream" }>["payload"];

export type LunaAgentUpdateHandler = (update: LunaAgentUpdate) => void;

export type LunaAgentTimelineEvent =
  | LunaAgentStream
  | {
      agentId: string;
      event: { type: "replacement"; epoch: string };
    }
  | {
      /**
       * A conversation rewind removed the rows anchored in `[retireFromSeq, seq)` from the active
       * history. Rows after `seq` belong to the rewound conversation.
       */
      agentId: string;
      event: { type: "rewind"; epoch: string; seq: number; retireFromSeq: number };
    }
  | {
      agentId: string;
      subscriptionId: string;
      event: { type: "subscription_restored" };
    }
  | { agentId: string; event: { type: "error"; error: string } };

export type LunaAgentTimelineSubscription = ReturnType<DaemonClient["subscribeAgentTimeline"]>;

export interface LunaAgentTimelineHandle {
  append(item: Omit<PluginTimelineItem, "pluginId">): Promise<{ seq: number; epoch: string }>;
  /**
   * Fetches a fresh timeline page through the existing daemon RPC. If the daemon
   * includes an agent snapshot in the response, the parent handle is updated to
   * that value.
   */
  refetch(options?: LunaAgentTimelineRefetchOptions): Promise<FetchAgentTimelinePayload>;
  /**
   * Delivers live events only. After reconnect, subscription_restored precedes
   * subsequent updates. History may have been missed; use refetch() to request
   * the range you need. No history is fetched automatically. A replacement event
   * invalidates the previous epoch. A rewind event removes `[retireFromSeq, seq)`
   * from the active history without changing the epoch. Subscription errors
   * release this observation.
   * Await the returned unsubscribe function's `ready` promise before starting
   * work that must be observed. It rejects if establishment fails.
   */
  subscribe(handler: (event: LunaAgentTimelineEvent) => void): LunaAgentTimelineSubscription;
}

export type LunaAgentBackgroundWorkItem = AgentBackgroundWorkItem;

export interface LunaAgentBackgroundWorkHandle {
  /** Stop one item and wait for provider confirmation. */
  stop(
    item: LunaAgentBackgroundWorkItem,
    options?: { requestId?: string; timeout?: number },
  ): Promise<void>;
  /** Reads the agent's current background work once. */
  list(options?: { requestId?: string; timeout?: number }): Promise<LunaAgentBackgroundWorkItem[]>;
  /**
   * Calls `listener` with the agent's current list once the subscription is established, again
   * after each reconnect, then with the full list each time it changes. Returns the unsubscribe
   * function.
   *
   * When reading the current list fails, `options.onError` receives the error and `listener` is
   * not called; without `onError` the error is logged. The read is not retried: the next
   * reconnect reads the list again.
   */
  subscribe(
    listener: (items: LunaAgentBackgroundWorkItem[]) => void,
    options?: LunaAgentBackgroundWorkSubscribeOptions,
  ): () => void;
}

export interface LunaAgentBackgroundWorkSubscribeOptions {
  /** Receives the error when reading the agent's current list fails. */
  onError?: (error: unknown) => void;
}

export type LunaAgentQueueItem = AgentQueueItem;
export type LunaAgentQueueState = AgentQueueListResult;
export type LunaAgentQueueWithdrawResult = AgentQueueWithdrawResult;
export type LunaAgentQueuePromoteResult = AgentQueuePromoteResult;

export interface LunaAgentQueueSubscribeOptions {
  /** Receives the error when reading the agent's current queue fails. */
  onError?: (error: unknown) => void;
}

export interface LunaAgentQueueHandle {
  list(options?: { requestId?: string; timeout?: number }): Promise<LunaAgentQueueState>;
  withdraw(
    messageId: string,
    options?: { requestId?: string; timeout?: number },
  ): Promise<LunaAgentQueueWithdrawResult>;
  promote(
    messageId: string,
    activeTurnBehavior: ActiveTurnBehavior,
    options?: { requestId?: string; timeout?: number },
  ): Promise<LunaAgentQueuePromoteResult>;
  subscribe(
    listener: (state: LunaAgentQueueState) => void,
    options?: LunaAgentQueueSubscribeOptions,
  ): () => void;
}

export interface LunaAgentHandle {
  readonly id: string;
  readonly address: AgentAddress;
  /**
   * `workspaceId` through `archivedAt` mirror the last snapshot this handle
   * observed. A handle from `ref()` reads `null` for all of them until
   * `refresh()`, `run()`, `waitForFinish()`, a timeline refetch, or
   * `subscribe()` delivers a snapshot. Optional snapshot values also read as
   * `null`; use `current()` when you need to distinguish those states.
   */
  readonly workspaceId: string | null;
  readonly cwd: string | null;
  readonly status: LunaAgent["status"] | null;
  readonly capabilities: LunaAgent["capabilities"] | null;
  readonly availableModes: LunaAgent["availableModes"] | null;
  readonly pendingPermissions: LunaAgent["pendingPermissions"] | null;
  readonly activeTurn: NonNullable<LunaAgent["activeTurn"]> | null;
  readonly lastUsage: NonNullable<LunaAgent["lastUsage"]> | null;
  readonly lastError: NonNullable<LunaAgent["lastError"]> | null;
  /** @deprecated Use `controls` and `options`. */
  readonly features: NonNullable<LunaAgent["features"]> | null;
  /** The provider options the agent runs with: `config.json` defaults merged with its own. */
  readonly options: NonNullable<LunaAgent["options"]> | null;
  /** How the provider wants its options drawn. Controls hold no value; read `options`. */
  readonly controls: NonNullable<LunaAgent["controls"]> | null;
  /** Data plugins stored on the agent. Luna never reads a key. */
  readonly metadata: NonNullable<LunaAgent["metadata"]> | null;
  readonly runtimeInfo: NonNullable<LunaAgent["runtimeInfo"]> | null;
  readonly archivedAt: NonNullable<LunaAgent["archivedAt"]> | null;
  readonly timeline: LunaAgentTimelineHandle;
  readonly backgroundWork: LunaAgentBackgroundWorkHandle;
  readonly queue: LunaAgentQueueHandle;
  current(): LunaAgent | null;
  refresh(requestId?: string): Promise<LunaAgentRefetchResult | null>;
  /**
   * Reopens the provider session with current configuration, rerunning session-open hooks.
   * Interrupts a running turn and returns the refreshed snapshot.
   */
  reload(options?: { requestId?: string }): Promise<LunaAgentRefetchResult | null>;
  send(text: string, options?: LunaAgentSendOptions): Promise<void>;
  respondToPermission(options: LunaAgentRespondToPermissionOptions): Promise<void>;
  /**
   * Changes the agent's own options: top-level keys replace, `null` removes the key so the
   * `config.json` default (or the provider's own default) applies again. Resolves once the
   * provider has applied the patch; a provider that cannot apply a key live rejects it.
   */
  setOptions(patch: Record<string, unknown>): Promise<void>;
  /** Top-level keys replace; `null` removes the key. Needs a host with `entityMetadata`. */
  setMetadata(patch: Record<string, JsonValue>): Promise<void>;
  /** Sends a prompt and resolves when that turn finishes or needs attention. */
  run(text: string, options?: LunaAgentRunOptions): Promise<LunaAgentRunResult>;
  /** Waits for the current turn, including one started with `prompt`. */
  waitForFinish(timeoutMs?: number): Promise<LunaAgentRunResult>;
  /**
   * Asks the running session for the slash commands and skills it actually
   * loaded. Providers answer from the live session, so this sees built-in and
   * bundled entries that no directory scan can find. The payload carries its own
   * `error` string; a provider that cannot answer reports it there rather than
   * rejecting.
   */
  commands(options?: LunaAgentCommandsOptions): Promise<LunaAgentCommandsResult>;
  archive(): Promise<{ archivedAt: string }>;
  detach(): Promise<void>;
  subscribe(handler: (update: LunaAgentUpdate) => void): () => void;
}

export interface LunaAgentActions {
  list(options: LunaAgentListOptions & { subscribe: {} }): Promise<
    LunaAgentListResult & {
      subscriptionId: string;
      subscription: OwnedSubscription<LunaAgentListResult>;
    }
  >;
  list(options?: LunaAgentListOptions): Promise<LunaAgentListResult>;
  ref(agent: string | LunaAgent): LunaAgentHandle;
  create(options: LunaAgentCreateOptions): Promise<LunaAgentHandle>;
  /**
   * Local event subscription over the low-level driver's agent_update stream.
   * The returned function only removes this SDK listener.
   */
  subscribe(handler: LunaAgentUpdateHandler): () => void;
}

export type LunaProviderModelsResult = ListProviderModelsResponseMessage["payload"];
export type LunaProviderModesResult = ListProviderModesResponseMessage["payload"];
type LunaProviderControlsDraft = ProviderControlsListRequestMessage["draftConfig"];
export interface LunaProviderControlsInput extends Omit<
  LunaProviderControlsDraft,
  "provider" | "model"
> {
  /** Provider and model in `provider/model` format. */
  provider: string;
}
export type LunaProviderControlsResult = ProviderControlsListResponseMessage["payload"];
/** @deprecated Use `LunaProviderControlsInput`. */
export type LunaProviderFeaturesInput = Omit<
  ListProviderFeaturesRequestMessage["draftConfig"],
  "provider" | "model"
> & { provider: string };
/** @deprecated Use `LunaProviderControlsResult`. */
export type LunaProviderFeaturesResult = ListProviderFeaturesResponseMessage["payload"];
export type LunaProviderAvailabilityResult = ListAvailableProvidersResponse["payload"];
export type LunaProviderSnapshotResult = GetProvidersSnapshotResponseMessage["payload"];
export type LunaProviderSnapshotUpdate = Extract<
  SessionOutboundMessage,
  { type: "providers_snapshot_update" }
>["payload"];
export type LunaProviderRefreshResult = RefreshProvidersSnapshotResponseMessage["payload"];
export type LunaProviderDiagnosticResult = ProviderDiagnosticResponseMessage["payload"];
export type LunaProviderUsageResult = ProviderUsageListResponseMessage["payload"];
export interface LunaProviderUsageOptions {
  requestId?: string;
}

export interface LunaProviderListOptions {
  cwd?: string;
  requestId?: string;
}

export interface LunaProviderRefreshOptions {
  cwd?: string;
  providers?: LunaAgentProvider[];
  requestId?: string;
}

export interface LunaProviderWaitOptions extends LunaProviderListOptions {
  timeoutMs?: number;
}

export interface LunaProviderActions {
  listModels(
    provider: LunaAgentProvider,
    options?: LunaProviderListOptions,
  ): Promise<LunaProviderModelsResult>;
  listModes(
    provider: LunaAgentProvider,
    options?: LunaProviderListOptions,
  ): Promise<LunaProviderModesResult>;
  /**
   * The controls a draft agent would show and the options it would run with, resolved by the
   * daemon from `config.json` defaults and the draft's own `providerOptions`.
   */
  listControls(
    draftConfig: LunaProviderControlsInput,
    options?: { requestId?: string },
  ): Promise<LunaProviderControlsResult>;
  /** @deprecated Use `listControls`. */
  listFeatures(
    draftConfig: LunaProviderFeaturesInput,
    options?: { requestId?: string },
  ): Promise<LunaProviderFeaturesResult>;
  listAvailable(options?: { requestId?: string }): Promise<LunaProviderAvailabilityResult>;
  snapshot(options?: LunaProviderListOptions): Promise<LunaProviderSnapshotResult>;
  /** Resolves after the daemon's lazy provider discovery has finished. */
  waitForReady(options?: LunaProviderWaitOptions): Promise<LunaProviderSnapshotResult>;
  refresh(options?: LunaProviderRefreshOptions): Promise<LunaProviderRefreshResult>;
  diagnostic(
    provider: LunaAgentProvider,
    options?: { requestId?: string },
  ): Promise<LunaProviderDiagnosticResult>;
  listUsage(options?: LunaProviderUsageOptions): Promise<LunaProviderUsageResult>;
  subscribe(handler: (update: LunaProviderSnapshotUpdate) => void): () => void;
}

export interface LunaConfigActions {
  /**
   * Reads daemon config through the existing config RPC. Provider profiles,
   * custom provider entries, keys/env, custom binaries, and provider enablement
   * are currently config-file-shaped daemon state, so the SDK exposes this raw
   * typed surface instead of pretending there are higher-level provider-settings
   * RPCs.
   */
  get(requestId?: string): Promise<{ requestId: string; config: MutableDaemonConfig }>;
  /**
   * Patches daemon config through the existing config RPC. The daemon validates
   * and persists supported fields; unsupported provider/settings workflows remain
   * daemon gaps until first-class RPCs exist.
   */
  patch(
    config: MutableDaemonConfigPatch,
    requestId?: string,
  ): Promise<{ requestId: string; config: MutableDaemonConfig }>;
}

export interface LunaApi {
  readonly hosts: LunaHostActions;
  dispose(): Promise<void>;
  observeEvents: DaemonClient["observeEvents"];
  readonly terminals: LunaTerminalActions;
  readonly workspaces: LunaWorkspaceActions;
  readonly projects: LunaProjectActions;
  readonly agents: LunaAgentActions;
  readonly providers: LunaProviderActions;
  readonly config: LunaConfigActions;
}

export interface LunaClient extends LunaApi {
  connect(): Promise<void>;
  close(): Promise<void>;
  ensureConnected(): void;
  getConnectionState(): ConnectionState;
}

export function createLunaClient(config: LunaClientConfig): LunaClient {
  const daemonClient = new DaemonClient({
    ...config,
    clientId: config.clientId ?? createGeneratedClientId(),
    clientType: "cli",
  });
  const api = createLunaApi(daemonClient);
  return {
    ...api,
    connect: () => daemonClient.connect(),
    close: async () => {
      try {
        await api.dispose();
      } finally {
        await daemonClient.close();
      }
    },
    ensureConnected: () => daemonClient.ensureConnected(),
    getConnectionState: () => daemonClient.getConnectionState(),
  };
}

function toDaemonAgentCreateOptions(
  options: LunaAgentCreateOptions,
  placement?: { workspaceId: string; cwd: string },
  serverId?: string,
): CreateAgentRequestOptions {
  const { config: agentConfig, cwd, parent, title, prompt, ...requestOptions } = options;
  const {
    provider: providerModel,
    options: ownOptions,
    featureValues,
    ...runtimeConfig
  } = agentConfig;
  // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01. An explicit option wins.
  const providerOptions = featureValues ? { ...featureValues, ...ownOptions } : ownOptions;
  const { provider, model } = parseProviderModel(providerModel);
  const relationship = parent ? encodeParent(parent, serverId) : {};
  return {
    ...requestOptions,
    config: {
      ...runtimeConfig,
      provider,
      model,
      cwd: placement?.cwd ?? cwd,
      ...(title !== undefined ? { title } : {}),
      ...(providerOptions !== undefined ? { providerOptions } : {}),
    },
    ...(placement ? { workspaceId: placement.workspaceId } : {}),
    ...(parent
      ? {
          ...relationship,
          labels: { ...requestOptions.labels, ...relationship.labels },
        }
      : {}),
    ...(prompt !== undefined ? { initialPrompt: prompt } : {}),
  };
}

export function createLunaApi(
  daemonClient: DaemonClient,
  scopeOptions?: { signal?: AbortSignal },
): LunaApi {
  const handles = new Set<{ release(): Promise<void> }>();
  const agentListeners = new Set<LunaAgentUpdateHandler>();
  const workspaceListeners = new Set<LunaWorkspaceUpdateHandler>();
  const lifetime = new AbortController();
  const own = <T extends { release(): Promise<void> }>(create: () => T): T => {
    if (lifetime.signal.aborted) throw new Error("Luna API is disposed");
    const handle = create();
    handles.add(handle);
    const release = handle.release.bind(handle);
    handle.release = async () => {
      await release();
      handles.delete(handle);
    };
    return handle;
  };
  const listenAgents = (handler: LunaAgentUpdateHandler) => {
    if (lifetime.signal.aborted) throw new Error("Luna API is disposed");
    agentListeners.add(handler);
    return () => {
      agentListeners.delete(handler);
    };
  };
  const listenWorkspaces = (handler: LunaWorkspaceUpdateHandler) => {
    if (lifetime.signal.aborted) throw new Error("Luna API is disposed");
    workspaceListeners.add(handler);
    return () => {
      workspaceListeners.delete(handler);
    };
  };
  const createAgentHandle = createAgentHandleFactory(
    daemonClient,
    listenAgents,
    (agentId, handler) => own(() => daemonClient.subscribeAgentTimeline(agentId, handler)),
    () => own(() => daemonClient.observeAgentBackgroundWork()),
    own,
  );
  const createAgent = async (
    options: LunaAgentCreateOptions,
    placement?: { workspaceId: string; cwd: string },
  ) => {
    const serverId = daemonClient.getLastServerInfoMessage()?.serverId;
    const foreignParent =
      options.background === undefined ? foreignParentHandle(options.parent, serverId) : null;
    const resolved = foreignParent
      ? await inheritParentBackground(options, foreignParent)
      : options;
    const agent = await daemonClient.createAgent(
      toDaemonAgentCreateOptions(resolved, placement, serverId),
    );
    return createAgentHandle(agent);
  };
  const terminals = createTerminalActions(daemonClient, async (workspaceId) => {
    const workspace = await createWorkspaceHandle(workspaceId).refresh();
    if (!workspace?.workspaceDirectory) {
      throw new Error(`Workspace ${workspaceId} is not active or has no available directory`);
    }
    return workspace.workspaceDirectory;
  });
  const createWorkspaceHandle = createWorkspaceHandleFactory(
    daemonClient,
    createAgent,
    terminals,
    listenWorkspaces,
  );

  let disposal: Promise<void> | null = null;
  const dispose = (): Promise<void> => {
    if (disposal) return disposal;
    lifetime.abort();
    scopeOptions?.signal?.removeEventListener("abort", abort);
    agentListeners.clear();
    workspaceListeners.clear();
    disposal = Promise.allSettled([...handles].map((handle) => handle.release())).then(
      (results) => {
        handles.clear();
        const failures = results.flatMap((result) =>
          result.status === "rejected" ? [result.reason] : [],
        );
        if (failures.length)
          throw new AggregateError(failures, "Failed to release API subscriptions");
        return undefined;
      },
    );
    return disposal;
  };
  const abort = () => {
    void dispose().catch((error) => console.error("API subscription cleanup failed", error));
  };
  if (scopeOptions?.signal?.aborted) abort();
  else scopeOptions?.signal?.addEventListener("abort", abort, { once: true });

  const observeEvents: DaemonClient["observeEvents"] = (events, options) =>
    own(() => daemonClient.observeEvents(events, options));

  const subscribeEvent = (
    event: "project.update" | "providers_snapshot_update",
    update: (message: SessionOutboundMessage) => void,
  ): (() => void) => {
    const observation = observeEvents([event]);
    observation.subscribe({ snapshot: () => {}, update });
    return () => {
      void observation
        .release()
        .catch((error) => console.error("Event subscription cleanup failed", error));
    };
  };

  function listWorkspaces(options: LunaWorkspaceListOptions & { subscribe: {} }): Promise<
    LunaWorkspaceListResult & {
      subscriptionId: string;
      subscription: OwnedSubscription<LunaWorkspaceListResult>;
    }
  >;
  function listWorkspaces(options?: LunaWorkspaceListOptions): Promise<LunaWorkspaceListResult>;
  async function listWorkspaces(
    options?: LunaWorkspaceListOptions,
  ): Promise<LunaWorkspaceListResult> {
    if (!options?.subscribe) return daemonClient.fetchWorkspaces(options);
    if (options.subscribe.subscriptionId !== undefined)
      throw new Error("Subscription IDs are assigned by the host");
    const subscription = own(() => daemonClient.observeWorkspaces(options));
    subscription.subscribe({
      snapshot: () => {},
      update: (message) => {
        if (message.type === "workspace_update")
          for (const listener of workspaceListeners) listener(message.payload);
      },
    });
    return { ...(await subscription.ready), subscription };
  }

  function listAgents(options: LunaAgentListOptions & { subscribe: {} }): Promise<
    LunaAgentListResult & {
      subscriptionId: string;
      subscription: OwnedSubscription<LunaAgentListResult>;
    }
  >;
  function listAgents(options?: LunaAgentListOptions): Promise<LunaAgentListResult>;
  async function listAgents(options?: LunaAgentListOptions): Promise<LunaAgentListResult> {
    if (!options?.subscribe) return daemonClient.fetchAgents(options);
    if (options.subscribe.subscriptionId !== undefined)
      throw new Error("Subscription IDs are assigned by the host");
    const subscription = own(() => daemonClient.observeAgents(options));
    subscription.subscribe({
      snapshot: () => {},
      update: (message) => {
        if (message.type === "agent_update")
          for (const listener of agentListeners) listener(message.payload);
      },
    });
    return { ...(await subscription.ready), subscription };
  }

  return {
    dispose,
    hosts: createHostActions(daemonClient, { own, signal: lifetime.signal, api: createLunaApi }),
    observeEvents,
    terminals,
    projects: {
      list: (options) => daemonClient.listProjects(options),
      subscribe: (handler) => {
        return subscribeEvent("project.update", (message) => {
          if (message.type === "project.update") handler(message.payload);
        });
      },
    },
    workspaces: {
      list: listWorkspaces,
      ref: (workspace) => createWorkspaceHandle(workspace),
      open: (input, requestId) =>
        openWorkspace(daemonClient, createWorkspaceHandle, input, requestId),
      create: async ({ requestId, agent, ...options }) => {
        const result = await daemonClient.createWorkspace(
          {
            ...options,
            ...(agent
              ? {
                  agent: toDaemonAgentCreateOptions(
                    agent,
                    undefined,
                    daemonClient.getLastServerInfoMessage()?.serverId,
                  ),
                }
              : {}),
          },
          requestId,
        );
        if (result.error || !result.workspace) {
          throw new Error(result.error ?? "The daemon did not create a workspace");
        }
        return createWorkspaceHandle(result.workspace);
      },
      archive: (workspace, requestId) =>
        daemonClient.archiveWorkspace(resolveWorkspaceId(workspace), requestId),
      subscribe: listenWorkspaces,
    },
    agents: {
      list: listAgents,
      ref: (agent) => createAgentHandle(agent),
      create: (options) => createAgent(options),
      subscribe: listenAgents,
    },
    providers: {
      listModels: (provider, options) => daemonClient.listProviderModels(provider, options),
      listModes: (provider, options) => daemonClient.listProviderModes(provider, options),
      listFeatures: ({ provider: providerModel, ...draftConfig }, options) => {
        const { provider, model } = parseProviderModel(providerModel);
        return daemonClient.listProviderFeatures({ ...draftConfig, provider, model }, options);
      },
      listControls: ({ provider: providerModel, ...draftConfig }, options) => {
        const { provider, model } = parseProviderModel(providerModel);
        return daemonClient.listProviderControls({ ...draftConfig, provider, model }, options);
      },
      listAvailable: (options) => daemonClient.listAvailableProviders(options),
      snapshot: (options) => daemonClient.getProvidersSnapshot(options),
      waitForReady: (options) =>
        waitForProvidersReady(
          daemonClient,
          observeEvents(["providers_snapshot_update"]),
          lifetime.signal,
          options,
        ),
      refresh: (options) => daemonClient.refreshProvidersSnapshot(options),
      diagnostic: (provider, options) => daemonClient.getProviderDiagnostic(provider, options),
      listUsage: (options) => listProviderUsage(daemonClient, options),
      subscribe: (handler) => {
        return subscribeEvent("providers_snapshot_update", (message) => {
          if (message.type === "providers_snapshot_update") handler(message.payload);
        });
      },
    },
    config: {
      get: (requestId) => daemonClient.getDaemonConfig(requestId),
      patch: (patch, requestId) => daemonClient.patchDaemonConfig(patch, requestId),
    },
  };
}

type WorkspaceHandleFactory = (workspace: string | LunaWorkspace) => LunaWorkspaceHandle;
type AgentHandleFactory = (agent: string | LunaAgent) => LunaAgentHandle;
type CreateAgent = (
  options: LunaAgentCreateOptions,
  placement?: { workspaceId: string; cwd: string },
) => Promise<LunaAgentHandle>;

function createWorkspaceHandleFactory(
  daemonClient: DaemonClient,
  createAgent: CreateAgent,
  terminals: LunaTerminalActions,
  listen: (handler: LunaWorkspaceUpdateHandler) => () => void,
): WorkspaceHandleFactory {
  return (workspace) => {
    const id = typeof workspace === "string" ? workspace : workspace.id;
    let current = typeof workspace === "string" ? null : workspace;

    const refresh = async (options?: { requestId?: string }) => {
      current = await daemonClient.findWorkspace(id, options);
      return current;
    };

    return {
      id,
      get projectId() {
        return current?.projectId ?? null;
      },
      get directory() {
        return current?.workspaceDirectory ?? null;
      },
      get name() {
        return current?.name ?? null;
      },
      get status() {
        return current?.status ?? null;
      },
      get metadata() {
        return current?.metadata ?? null;
      },
      agents: {
        create: async (options) => {
          const snapshot = current ?? (await refresh());
          if (!snapshot?.workspaceDirectory) {
            throw new Error(`Workspace ${id} has no available directory`);
          }
          return createAgent(
            { ...options, cwd: snapshot.workspaceDirectory },
            { workspaceId: id, cwd: snapshot.workspaceDirectory },
          );
        },
      },
      terminals: {
        create: (options) => terminals.create({ ...options, workspaceId: id }),
        list: (options) => terminals.list({ ...options, workspaceId: id }),
      },
      current: () => current,
      refresh,
      setTitle: (title, requestId) => daemonClient.setWorkspaceTitle(id, title, requestId),
      setMetadata: async (patch) => {
        const metadata = await daemonClient.setWorkspaceMetadata(id, patch);
        if (current) current = { ...current, metadata };
      },
      setPinned: (pinned) => daemonClient.setWorkspacePinned(id, pinned),
      setLabel: (name, options) =>
        assignWorkspaceLabel({
          client: daemonClient,
          workspaceId: id,
          name,
          assigned: options.assigned,
        }),
      setBaseBranch: (options) =>
        daemonClient.setWorkspaceBaseBranch({ ...options, workspaceId: id }),
      archive: async (requestId) => {
        const result = await daemonClient.archiveWorkspace(id, requestId);
        if (current) {
          current = { ...current, archivingAt: result.archivedAt };
        }
        return result;
      },
      subscribe: (handler) =>
        listen((update) => {
          if (update.kind === "upsert" && update.workspace.id === id) {
            current = update.workspace;
            handler(update);
          }
          if (update.kind === "remove" && update.id === id) {
            handler(update);
          }
        }),
    };
  };
}

function subscribeAgentObservation<T>(
  createObservation: () => OwnedSubscription<unknown>,
  fetchSnapshot: () => Promise<T>,
  extractUpdate: (message: SessionOutboundMessage) => T | null,
  listener: (value: T) => void,
  options: { onError?: (error: unknown) => void; label: string },
): () => void {
  const observation = createObservation();
  // Bumped by every delivery so a list answered after a newer update is dropped.
  let sequence = 0;
  let released = false;
  const reportError = (error: unknown) => {
    if (released) return;
    if (options.onError) options.onError(error);
    else console.error(`${options.label} subscription failed`, error);
  };
  observation.subscribe({
    error: reportError,
    snapshot: () => {
      const listed = ++sequence;
      void fetchSnapshot()
        .then((value) => {
          if (!released && listed === sequence) listener(value);
          return undefined;
        })
        .catch(reportError);
    },
    update: (message) => {
      const value = extractUpdate(message);
      if (value === null) return;
      sequence++;
      listener(value);
    },
  });
  return () => {
    released = true;
    void observation
      .release()
      .catch((error) => console.error(`${options.label} subscription cleanup failed`, error));
  };
}

function createAgentHandleFactory(
  daemonClient: DaemonClient,
  listen: (handler: LunaAgentUpdateHandler) => () => void,
  subscribeTimeline: DaemonClient["subscribeAgentTimeline"],
  observeBackgroundWork: () => ReturnType<DaemonClient["observeAgentBackgroundWork"]>,
  own: <T extends { release(): Promise<void> }>(create: () => T) => T,
): AgentHandleFactory {
  return (agent) => {
    const id = typeof agent === "string" ? agent : agent.id;
    let current = typeof agent === "string" ? null : agent;

    let serverId = daemonClient.getLastServerInfoMessage()?.serverId;
    const handle: LunaAgentHandle = {
      id,
      get address() {
        serverId ??= daemonClient.getLastServerInfoMessage()?.serverId;
        if (!serverId) throw new Error("Connect to a host before obtaining an agent address");
        return { serverId, agentId: id };
      },
      timeline: {
        append: (item) => daemonClient.appendAgentTimelineItem(id, item),
        refetch: async (options) => {
          const result = await daemonClient.fetchAgentTimeline(id, options);
          if (result.agent) {
            current = result.agent;
          }
          return result;
        },
        subscribe: (handler) =>
          subscribeTimeline(id, (message) => {
            switch (message.type) {
              case "agent_stream":
                return handler(message.payload);
              case "agent.timeline.subscription_restored":
                return handler({
                  agentId: id,
                  subscriptionId: message.payload.subscriptionId,
                  event: { type: "subscription_restored" },
                });
              case "agent.timeline.error":
                return handler({
                  agentId: id,
                  event: { type: "error", error: message.payload.error },
                });
              case "agent.timeline.replacement":
                return handler({
                  agentId: id,
                  event: { type: "replacement", epoch: message.payload.epoch },
                });
              case "agent.timeline.rewind":
                return handler({
                  agentId: id,
                  event: {
                    type: "rewind",
                    epoch: message.payload.epoch,
                    seq: message.payload.seq,
                    retireFromSeq: message.payload.retireFromSeq,
                  },
                });
            }
          }),
      },
      backgroundWork: {
        stop: (item, options) => daemonClient.stopAgentBackgroundWork(id, item, options),
        list: (options) => daemonClient.listAgentBackgroundWork(id, options),
        subscribe: (listener, options) =>
          subscribeAgentObservation(
            observeBackgroundWork,
            () => daemonClient.listAgentBackgroundWork(id),
            (message) =>
              message.type === "agent.background_work.update" && message.payload.agentId === id
                ? message.payload.items
                : null,
            listener,
            { onError: options?.onError, label: "Background work" },
          ),
      },
      queue: {
        list: (options) => daemonClient.listAgentQueue(id, options),
        withdraw: (messageId, options) =>
          daemonClient.withdrawAgentQueueItem(id, messageId, options),
        promote: (messageId, activeTurnBehavior, options) =>
          daemonClient.promoteAgentQueueItem(id, messageId, activeTurnBehavior, options),
        subscribe: (listener, options) => {
          const store = daemonClient.agentQueue(id);
          let lastDelivered: unknown = null;
          let lastReportedError: Error | null = null;
          const deliver = () => {
            const snapshot = store.getSnapshot();
            if (snapshot.status === "error") {
              if (snapshot.error && snapshot.error !== lastReportedError) {
                lastReportedError = snapshot.error;
                if (options?.onError) options.onError(snapshot.error);
                else console.error("Agent queue subscription failed", snapshot.error);
              }
              return;
            }
            lastReportedError = null;
            if (snapshot.status !== "ready" || !snapshot.data || snapshot.data === lastDelivered) {
              return;
            }
            lastDelivered = snapshot.data;
            listener({ held: snapshot.data.meta.held, items: [...snapshot.data.items] });
          };
          const subscription = own(() => {
            const unsubscribe = store.subscribe(deliver);
            return { release: async () => unsubscribe() };
          });
          deliver();
          return () => {
            void subscription.release();
          };
        },
      },
      get workspaceId() {
        return current?.workspaceId ?? null;
      },
      get cwd() {
        return current?.cwd ?? null;
      },
      get status() {
        return current?.status ?? null;
      },
      get capabilities() {
        return current?.capabilities ?? null;
      },
      get availableModes() {
        return current?.availableModes ?? null;
      },
      get pendingPermissions() {
        return current?.pendingPermissions ?? null;
      },
      get activeTurn() {
        return current?.activeTurn ?? null;
      },
      get lastUsage() {
        return current?.lastUsage ?? null;
      },
      get lastError() {
        return current?.lastError ?? null;
      },
      get features() {
        return current?.features ?? null;
      },
      get options() {
        return current?.options ?? null;
      },
      get controls() {
        return current?.controls ?? null;
      },
      get metadata() {
        return current?.metadata ?? null;
      },
      get runtimeInfo() {
        return current?.runtimeInfo ?? null;
      },
      get archivedAt() {
        return current?.archivedAt ?? null;
      },
      current: () => current,
      refresh: async (requestId) => {
        const result = await daemonClient.fetchAgent({ agentId: id, requestId });
        current = result?.agent ?? null;
        return result;
      },
      reload: async (options) => {
        await daemonClient.refreshAgent(id, options?.requestId);
        const result = await daemonClient.fetchAgent({ agentId: id });
        current = result?.agent ?? null;
        return result;
      },
      send: async (text, options) => {
        await daemonClient.sendAgentMessage(id, text, options);
      },
      setOptions: async (patch) => {
        await daemonClient.setAgentOptions(id, patch);
      },
      setMetadata: async (patch) => {
        const metadata = await daemonClient.setAgentMetadata(id, patch);
        if (current) current = { ...current, metadata };
      },
      respondToPermission: async ({ requestId, response }) => {
        await daemonClient.respondToPermission(id, requestId, response);
      },
      run: async (text, options) => {
        const { timeoutMs, ...sendOptions } = options ?? {};
        await daemonClient.sendAgentMessage(id, text, sendOptions);
        const result = await daemonClient.waitForFinish(
          id,
          timeoutMs ?? DEFAULT_WAIT_FOR_FINISH_MS,
        );
        if (result.final) {
          current = result.final;
        }
        return result;
      },
      waitForFinish: async (timeoutMs) => {
        const result = await daemonClient.waitForFinish(
          id,
          timeoutMs ?? DEFAULT_WAIT_FOR_FINISH_MS,
        );
        if (result.final) {
          current = result.final;
        }
        return result;
      },
      commands: (options) => daemonClient.listCommands({ agentId: id, ...options }),
      archive: async () => {
        const result = await daemonClient.archiveAgent(id);
        if (current) {
          current = { ...current, archivedAt: result.archivedAt };
        }
        return result;
      },
      detach: async () => {
        await daemonClient.detachAgent(id);
      },
      subscribe: (handler) =>
        listen((update) => {
          if (update.kind === "upsert" && update.agent.id === id) {
            current = update.agent;
            handler(update);
          }
          if (update.kind === "remove" && update.agentId === id) {
            handler(update);
          }
        }),
    };

    return handle;
  };
}

async function openWorkspace(
  daemonClient: DaemonClient,
  createWorkspaceHandle: WorkspaceHandleFactory,
  input: string | LunaWorkspaceOpenOptions,
  requestId?: string,
): Promise<LunaWorkspaceHandle> {
  const options = typeof input === "string" ? { cwd: input, requestId } : input;
  const result = await daemonClient.openProject(options.cwd, options.requestId);
  if (result.error || !result.workspace) {
    throw new Error(result.error ?? `The daemon did not open a workspace for ${options.cwd}`);
  }
  return createWorkspaceHandle(result.workspace);
}

function resolveWorkspaceId(workspace: string | LunaWorkspaceHandle): string {
  return typeof workspace === "string" ? workspace : workspace.id;
}

function foreignParentHandle(
  parent: LunaAgentCreateOptions["parent"],
  serverId: string | undefined,
): LunaAgentHandle | null {
  if (!parent || typeof parent === "string" || !("address" in parent)) return null;
  return parent.address.serverId === serverId ? null : parent;
}

// A host inherits background from a caller it can see. A parent on another host is invisible to
// it, so a handle passes its own value on. A bare foreign address can't; pass background then.
async function inheritParentBackground(
  options: LunaAgentCreateOptions,
  parent: LunaAgentHandle,
): Promise<LunaAgentCreateOptions> {
  const snapshot = parent.current() ?? (await parent.refresh())?.agent;
  return snapshot?.background ? { ...options, background: true } : options;
}

function encodeParent(
  parent: string | AgentAddress | LunaAgentHandle,
  serverId?: string,
): Pick<CreateAgentRequestOptions, "callerAgentId" | "labels"> {
  if (typeof parent === "string") return { callerAgentId: parent };
  const address = "address" in parent ? parent.address : parent;
  if (!serverId) throw new Error("Connect to a host before creating a child");
  return address.serverId === serverId
    ? { callerAgentId: address.agentId, labels: parentAddressLabels(address) }
    : { labels: parentAddressLabels(address) };
}

function parseProviderModel(selection: string): { provider: string; model: string } {
  const separator = selection.indexOf("/");
  if (separator <= 0 || separator === selection.length - 1) {
    throw new Error('Expected config.provider in "provider/model" format');
  }
  return {
    provider: selection.slice(0, separator),
    model: selection.slice(separator + 1),
  };
}

function listProviderUsage(
  daemonClient: DaemonClient,
  options?: LunaProviderUsageOptions,
): Promise<LunaProviderUsageResult> {
  daemonClient.ensureConnected();
  // COMPAT(providerUsageList): added in v0.1.98, remove after 2027-02-28 once daemon floor >= v0.1.98.
  if (daemonClient.getLastServerInfoMessage()?.features?.providerUsageList !== true) {
    return Promise.reject(new Error("Update the host to list provider usage."));
  }
  return daemonClient.listProviderUsage(options);
}

async function waitForProvidersReady(
  daemonClient: DaemonClient,
  observation: ReturnType<DaemonClient["observeEvents"]>,
  signal: AbortSignal,
  options: LunaProviderWaitOptions = {},
): Promise<LunaProviderSnapshotResult> {
  const { timeoutMs = 60_000, ...snapshotOptions } = options;

  try {
    await observation.ready;
    if (signal.aborted) throw new Error("Luna API is disposed");
    return await new Promise<LunaProviderSnapshotResult>((resolve, reject) => {
      let settled = false;
      let requestId: string | null = null;
      let snapshotCwd: string | undefined;
      const pendingUpdates = new Map<string | undefined, LunaProviderSnapshotUpdate>();
      let latestEntries: LunaProviderSnapshotResult["entries"] = [];

      const cleanup = () => {
        clearTimeout(timeout);
        unsubscribe();
        signal.removeEventListener("abort", abort);
      };
      const finish = (snapshot: LunaProviderSnapshotResult) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(snapshot);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      const updateMatches = (update: LunaProviderSnapshotUpdate) => update.cwd === snapshotCwd;

      const unsubscribe = observation.subscribe({
        snapshot: () => {},
        update: (message) => {
          if (message.type !== "providers_snapshot_update") return;
          const update = message.payload;
          if (!requestId) {
            pendingUpdates.set(update.cwd, update);
            return;
          }
          if (!updateMatches(update)) return;
          latestEntries = update.entries;
          if (update.entries.some((entry) => entry.status === "loading")) return;
          finish({ ...update, requestId });
        },
      });
      const abort = () => fail(new Error("Luna API is disposed"));
      signal.addEventListener("abort", abort, { once: true });

      const timeout = setTimeout(() => {
        const loading = latestEntries
          .filter((entry) => entry.status === "loading")
          .map((entry) => entry.provider)
          .join(", ");
        fail(
          new Error(
            loading
              ? `Timed out waiting for providers: ${loading}`
              : "Timed out waiting for provider discovery",
          ),
        );
      }, timeoutMs);

      void daemonClient
        .getProvidersSnapshot(snapshotOptions)
        .then((snapshot) => {
          requestId = snapshot.requestId;
          snapshotCwd = snapshot.cwd;
          latestEntries = snapshot.entries;
          if (!snapshot.entries.some((entry) => entry.status === "loading")) {
            finish(snapshot);
            return;
          }
          const pendingUpdate = pendingUpdates.get(snapshotCwd);
          if (pendingUpdate && !pendingUpdate.entries.some((entry) => entry.status === "loading")) {
            finish({ ...pendingUpdate, requestId });
          }
          return undefined;
        })
        .catch(fail);
    });
  } finally {
    await observation.release();
  }
}

function createGeneratedClientId(): string {
  const randomId =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `luna-sdk-${randomId}`;
}

export type { DiffCompare, DiffState, DiffEntry, ResolvedShas } from "./diff/index.js";

interface WorkspaceLabelAssignment {
  client: DaemonClient;
  workspaceId: string;
  name: string;
  assigned: boolean;
}
async function assignWorkspaceLabel(
  input: WorkspaceLabelAssignment,
): Promise<{ labels: string[] }> {
  input.client.ensureConnected();
  // COMPAT(workspaceLabels): added in v0.5.0, remove gate after 2027-08-14.
  if (input.client.getLastServerInfoMessage()?.features?.workspaceLabels !== true)
    throw new Error("Update the host to assign workspace labels.");
  const catalog = await input.client.listWorkspaceLabels();
  const key = workspaceLabelKey(input.name);
  const existing = catalog.labels.find((label) => workspaceLabelKey(label.name) === key);
  const label = existing ?? { name: input.name, color: "violet" as const };
  const result = await input.client.setWorkspaceLabel({
    workspaceId: input.workspaceId,
    label,
    assigned: input.assigned,
  });
  return { labels: result.workspaceLabels };
}
