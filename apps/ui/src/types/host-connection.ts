import {
  normalizeHostPort,
  normalizeLoopbackToLocalhost,
  parseHostPort,
  serializeConnectionUri,
} from "@getluna/protocol/daemon-endpoints";
import {
  DirectTcpHostConnectionSchema,
  type DirectTcpHostConnection as WireDirectTcpHostConnection,
} from "@getluna/protocol/host-connection-schema";
import {
  DEFAULT_SSH_DAEMON_PORT,
  serializeSshTransportUri,
  validatePort,
  validateSshHost,
} from "@getluna/protocol/ssh-transport";
import {
  type HostAppearance,
  defaultHostAppearance,
  HostAppearanceSchema,
} from "@/hosts/appearance";
import { z } from "zod";

export { DirectTcpHostConnectionSchema };
export type DirectTcpHostConnection = Omit<WireDirectTcpHostConnection, "password">;

export interface DirectSocketHostConnection {
  id: string;
  type: "directSocket";
  path: string;
}

export interface DirectPipeHostConnection {
  id: string;
  type: "directPipe";
  path: string;
}

export interface RemoteSshHostConnection {
  id: string;
  type: "remoteSsh";
  host: string;
  sshPort?: number;
  daemonPort?: number;
}

export interface RoutedHostConnection {
  id: string;
  type: "routed";
  originServerId: string;
}

export type HostConnection =
  | RoutedHostConnection
  | DirectTcpHostConnection
  | DirectSocketHostConnection
  | DirectPipeHostConnection
  | RemoteSshHostConnection;

export type HostLifecycle = Record<string, never>;

export interface HostProfile {
  serverId: string;
  password?: string;
  label: string;
  appearance: HostAppearance;
  lifecycle: HostLifecycle;
  connections: HostConnection[];
  preferredConnectionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export function defaultLifecycle(): HostLifecycle {
  return {};
}

export function normalizeHostLabel(value: string | null | undefined, serverId: string): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : serverId;
}

export function orderHostsLocalFirst<T extends { serverId: string }>(
  hosts: T[],
  localServerId: string | null,
): T[] {
  if (!localServerId) {
    return hosts;
  }
  const localIndex = hosts.findIndex((host) => host.serverId === localServerId);
  if (localIndex <= 0) {
    return hosts;
  }
  const ordered = hosts.slice();
  const [local] = ordered.splice(localIndex, 1);
  if (local) {
    ordered.unshift(local);
  }
  return ordered;
}

/**
 * Resolves which host a settings host section should target: the picker
 * selection, else the local daemon, else the first connected host.
 *
 * Only a serverId that names a currently connected host is used. Both the
 * selection and the local daemon can name a host that isn't connected (a stale
 * selection, or a local daemon whose id persists in storage while it's stopped);
 * using one would resolve the section to an unknown id and render "host not found".
 */
export function resolveActiveHostServerId(params: {
  selectedServerId: string | null;
  localServerId: string | null;
  hosts: readonly { serverId: string }[];
  orderedHosts: readonly { serverId: string }[];
}): string | null {
  const { selectedServerId, localServerId, hosts, orderedHosts } = params;
  const connected = (serverId: string | null): string | null =>
    serverId && hosts.some((host) => host.serverId === serverId) ? serverId : null;
  return (
    connected(selectedServerId) ?? connected(localServerId) ?? orderedHosts[0]?.serverId ?? null
  );
}

function hostConnectionEquals(left: HostConnection, right: HostConnection): boolean {
  if (left.type !== right.type || left.id !== right.id) {
    return false;
  }

  if (left.type === "routed" && right.type === "routed")
    return left.originServerId === right.originServerId;
  if (left.type === "directTcp" && right.type === "directTcp") {
    return left.endpoint === right.endpoint && (left.useTls ?? false) === (right.useTls ?? false);
  }
  if (left.type === "directSocket" && right.type === "directSocket") {
    return left.path === right.path;
  }
  if (left.type === "directPipe" && right.type === "directPipe") {
    return left.path === right.path;
  }
  if (left.type === "remoteSsh" && right.type === "remoteSsh") {
    return remoteSshConnectionEquals(left, right);
  }

  return false;
}

function remoteSshConnectionEquals(
  left: RemoteSshHostConnection,
  right: RemoteSshHostConnection,
): boolean {
  return (
    left.host === right.host &&
    left.sshPort === right.sshPort &&
    left.daemonPort === right.daemonPort
  );
}

function hostLifecycleEquals(left: HostLifecycle, right: HostLifecycle): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function upsertHostConnectionById(
  connections: HostConnection[],
  connection: HostConnection,
): HostConnection[] {
  const next: HostConnection[] = [];
  let replaced = false;
  for (const existing of connections) {
    if (existing.id !== connection.id) {
      next.push(existing);
      continue;
    }

    if (replaced) continue;
    next.push(connection);
    replaced = true;
  }
  if (!replaced) next.push(connection);
  return next;
}

function hasProfileChanged(input: {
  matchingCount: number;
  previous: HostProfile;
  serverId: string;
  password?: string;
  createdAt: string;
  label: string;
  preferredConnectionId: string;
  lifecycle: HostLifecycle;
  connections: HostConnection[];
}): boolean {
  const { previous, connections } = input;
  return (
    input.matchingCount > 1 ||
    previous.serverId !== input.serverId ||
    input.password !== previous.password ||
    input.createdAt !== previous.createdAt ||
    input.label !== previous.label ||
    input.preferredConnectionId !== previous.preferredConnectionId ||
    !hostLifecycleEquals(previous.lifecycle, input.lifecycle) ||
    connections.length !== previous.connections.length ||
    connections.some((candidate, index) => {
      const old = previous.connections[index];
      return !old || !hostConnectionEquals(candidate, old);
    })
  );
}

export interface UpsertHostConnectionResult {
  profiles: HostProfile[];
}

export function upsertHostConnectionInProfiles(input: {
  profiles: HostProfile[];
  serverId: string;
  label?: string;
  connection: HostConnection;
  password?: string;
  now?: string;
}): UpsertHostConnectionResult {
  const serverId = input.serverId.trim();
  if (!serverId) {
    throw new Error("serverId is required");
  }

  const now = input.now ?? new Date().toISOString();
  const password = input.password;
  const normalizedConnection = input.connection;
  const labelTrimmed = input.label?.trim() ?? "";
  const derivedLabel = labelTrimmed || serverId;
  const existing = input.profiles;
  const matchingIndexes = existing.reduce<number[]>((matches, daemon, index) => {
    if (
      daemon.serverId === serverId ||
      // A routed candidate names its origin; its destination belongs to the host profile.
      (normalizedConnection.type !== "routed" &&
        daemon.connections.some((existingConnection) =>
          hostConnectionEquals(existingConnection, normalizedConnection),
        ))
    ) {
      matches.push(index);
    }
    return matches;
  }, []);

  if (matchingIndexes.length === 0) {
    const profile: HostProfile = {
      serverId,
      ...(password ? { password } : {}),
      label: derivedLabel,
      appearance: defaultHostAppearance(),
      lifecycle: defaultLifecycle(),
      connections: [normalizedConnection],
      preferredConnectionId: normalizedConnection.id,
      createdAt: now,
      updatedAt: now,
    };
    return { profiles: [...existing, profile] };
  }

  const matchedProfiles = matchingIndexes.map((index) => existing[index]);
  const prev = matchedProfiles.find((daemon) => daemon.serverId === serverId) ?? matchedProfiles[0];
  const savedConnections = matchedProfiles.flatMap((daemon) => daemon.connections);
  const nextConnections = upsertHostConnectionById(savedConnections, normalizedConnection);
  const { password: savedPassword, ...prevWithoutPassword } = prev;
  const nextPassword = password || savedPassword;
  const nextLifecycle = prev.lifecycle;
  const nextLabel = prev.label === prev.serverId ? derivedLabel : prev.label;
  const nextPreferredConnectionId =
    prev.preferredConnectionId &&
    nextConnections.some((connection) => connection.id === prev.preferredConnectionId)
      ? prev.preferredConnectionId
      : normalizedConnection.id;
  const nextCreatedAt = matchedProfiles.reduce(
    (earliest, daemon) => (daemon.createdAt < earliest ? daemon.createdAt : earliest),
    prev.createdAt,
  );
  const changed = hasProfileChanged({
    matchingCount: matchingIndexes.length,
    previous: prev,
    serverId,
    password: nextPassword,
    createdAt: nextCreatedAt,
    label: nextLabel,
    preferredConnectionId: nextPreferredConnectionId,
    lifecycle: nextLifecycle,
    connections: nextConnections,
  });

  if (!changed) {
    return { profiles: existing };
  }

  const nextProfile: HostProfile = {
    ...prevWithoutPassword,
    ...(nextPassword ? { password: nextPassword } : {}),
    serverId,
    label: nextLabel,
    lifecycle: nextLifecycle,
    connections: nextConnections,
    preferredConnectionId: nextPreferredConnectionId,
    createdAt: nextCreatedAt,
    updatedAt: now,
  };

  const firstIndex = matchingIndexes[0];
  const matchingIndexSet = new Set(matchingIndexes);
  const next = existing.filter((_daemon, index) => !matchingIndexSet.has(index));
  next.splice(firstIndex, 0, nextProfile);
  return { profiles: next };
}

export function connectionFromListen(listen: string): HostConnection | null {
  const normalizedListen = listen.trim();
  if (!normalizedListen) {
    return null;
  }

  if (normalizedListen.startsWith("pipe://")) {
    const path = normalizedListen.slice("pipe://".length).trim();
    return path ? { id: `pipe:${path}`, type: "directPipe", path } : null;
  }

  if (normalizedListen.startsWith("unix://")) {
    const path = normalizedListen.slice("unix://".length).trim();
    return path ? { id: `socket:${path}`, type: "directSocket", path } : null;
  }

  if (normalizedListen.startsWith("\\\\.\\pipe\\")) {
    return {
      id: `pipe:${normalizedListen}`,
      type: "directPipe",
      path: normalizedListen,
    };
  }

  if (normalizedListen.startsWith("/")) {
    return {
      id: `socket:${normalizedListen}`,
      type: "directSocket",
      path: normalizedListen,
    };
  }

  try {
    const endpoint = normalizeLoopbackToLocalhost(normalizeHostPort(normalizedListen));
    return {
      id: `direct:${endpoint}`,
      type: "directTcp",
      endpoint,
    };
  } catch {
    return null;
  }
}

/**
 * The host connection string (`@getluna/protocol/host-target` grammar) that dials
 * this connection, or null for a routed connection, which has no address of its own.
 */
export function hostConnectionUri(connection: HostConnection, _serverId: string): string | null {
  switch (connection.type) {
    case "directTcp":
      return serializeConnectionUri({
        ...parseHostPort(connection.endpoint),
        useTls: connection.useTls ?? false,
      });
    case "directSocket":
      return `unix://${connection.path}`;
    case "directPipe":
      return `pipe://${connection.path}`;
    case "remoteSsh":
      return serializeSshTransportUri(connection);
    case "routed":
      return null;
  }
}

export function createRemoteSshHostConnection(input: {
  host: string;
  sshPort?: number;
  daemonPort?: number;
}): RemoteSshHostConnection {
  const host = validateSshHost(input.host);
  const sshPort = input.sshPort === undefined ? undefined : validatePort(input.sshPort, "SSH port");

  const daemonPort =
    input.daemonPort === undefined || input.daemonPort === DEFAULT_SSH_DAEMON_PORT
      ? undefined
      : validatePort(input.daemonPort, "Daemon port");

  const id = [
    "ssh",
    encodeURIComponent(host),
    sshPort === undefined ? "" : String(sshPort),
    daemonPort === undefined ? "" : String(daemonPort),
  ].join(":");

  return {
    id,
    type: "remoteSsh",
    host,
    ...(sshPort !== undefined ? { sshPort } : {}),
    ...(daemonPort !== undefined ? { daemonPort } : {}),
  };
}

const StoredHostConnectionSchema = z.discriminatedUnion("type", [
  z.strictObject({ id: z.string(), type: z.literal("routed"), originServerId: z.string().min(1) }),
  z.strictObject({
    id: z.string().optional(),
    type: z.literal("directTcp"),
    endpoint: z.string(),
    useTls: z.boolean().optional(),
    password: z.string().optional(),
  }),
  z.strictObject({
    id: z.string().optional(),
    type: z.literal("directSocket"),
    path: z.string(),
  }),
  z.strictObject({
    id: z.string().optional(),
    type: z.literal("directPipe"),
    path: z.string(),
  }),
  z.strictObject({
    id: z.string().optional(),
    type: z.literal("remoteSsh"),
    host: z.string(),
    sshPort: z.number().optional(),
    daemonPort: z.number().optional(),
  }),
]);
const StoredHostProfileSchema = z.strictObject({
  serverId: z.string().trim().min(1),
  password: z.string().optional(),
  label: z.string().optional(),
  appearance: HostAppearanceSchema.optional(),
  lifecycle: z.strictObject({}).optional(),
  // Read one by one, so a connection kind another build wrote skips only that connection.
  connections: z.array(z.unknown()).min(1),
  preferredConnectionId: z.string().nullable().optional(),
  createdAt: z.string().datetime({ offset: true }).optional(),
  updatedAt: z.string().datetime({ offset: true }).optional(),
});
type StoredHostConnection = z.infer<typeof StoredHostConnectionSchema>;

function normalizeStoredConnection(connection: StoredHostConnection): HostConnection | null {
  if (connection.type === "routed") return connection;
  if (connection.type === "directTcp") {
    try {
      const endpoint = normalizeLoopbackToLocalhost(normalizeHostPort(connection.endpoint));
      const parsed = DirectTcpHostConnectionSchema.parse({
        id: `direct:${endpoint}`,
        type: "directTcp",
        endpoint,
        useTls: connection.useTls,
      });
      return { id: parsed.id, type: parsed.type, endpoint: parsed.endpoint, useTls: parsed.useTls };
    } catch {
      return null;
    }
  }
  if (connection.type === "directSocket") {
    const path = connection.path.trim();
    return path ? { id: `socket:${path}`, type: "directSocket", path } : null;
  }
  if (connection.type === "directPipe") {
    const path = connection.path.trim();
    return path ? { id: `pipe:${path}`, type: "directPipe", path } : null;
  }
  if (connection.type === "remoteSsh") {
    try {
      return createRemoteSshHostConnection({
        host: connection.host,
        ...(connection.sshPort !== undefined ? { sshPort: connection.sshPort } : {}),
        ...(connection.daemonPort !== undefined ? { daemonPort: connection.daemonPort } : {}),
      });
    } catch {
      return null;
    }
  }
  return null;
}

export function normalizeStoredHostProfile(entry: unknown): HostProfile | null {
  return readStoredHost(entry)?.profile ?? null;
}

interface StoredHostRead {
  profile: HostProfile;
  unreadableConnections: unknown[];
  movedConnectionPassword: boolean;
}

function readStoredHost(entry: unknown): StoredHostRead | null {
  const result = StoredHostProfileSchema.safeParse(entry);
  if (!result.success) {
    return null;
  }
  const record = result.data;
  const serverId = record.serverId;
  const storedConnections: StoredHostConnection[] = [];
  const unreadableConnections: unknown[] = [];
  for (const stored of record.connections) {
    const parsed = StoredHostConnectionSchema.safeParse(stored);
    if (parsed.success) storedConnections.push(parsed.data);
    else unreadableConnections.push(stored);
  }
  // COMPAT(connectionPassword): added in v0.9.1, remove after 2027-03-24 once stored direct passwords have migrated.
  const legacyPassword = storedConnections.find(
    (connection) => connection.type === "directTcp" && connection.password,
  );
  const password =
    record.password ?? (legacyPassword?.type === "directTcp" ? legacyPassword.password : undefined);

  const connections = storedConnections
    .map((connection) => normalizeStoredConnection(connection))
    .filter((connection): connection is HostConnection => connection !== null);
  if (connections.length === 0) {
    return null;
  }

  const now = new Date().toISOString();
  const label = normalizeHostLabel(record.label, serverId);
  const preferredConnectionId =
    record.preferredConnectionId !== null &&
    record.preferredConnectionId !== undefined &&
    connections.some((connection) => connection.id === record.preferredConnectionId)
      ? record.preferredConnectionId
      : (connections[0]?.id ?? null);

  return {
    profile: {
      serverId,
      ...(password ? { password } : {}),
      label,
      appearance: record.appearance ?? defaultHostAppearance(),
      lifecycle: defaultLifecycle(),
      connections,
      preferredConnectionId,
      createdAt: record.createdAt ?? now,
      updatedAt: record.updatedAt ?? now,
    },
    unreadableConnections,
    movedConnectionPassword: legacyPassword !== undefined,
  };
}

/**
 * Stored registry entries this build can't read, such as a connection kind added by a newer
 * build. `writeHostRegistry` writes them back so that build still finds them.
 */
export interface UnreadableHostEntries {
  hosts: unknown[];
  connectionsByServerId: Map<string, unknown[]>;
}

export function readHostRegistry(stored: unknown[]): {
  hosts: HostProfile[];
  unreadable: UnreadableHostEntries;
  // COMPAT(connectionPassword): added in v0.9.1, remove after 2027-03-24 with stored-password migration.
  movedConnectionPassword: boolean;
} {
  const hosts: HostProfile[] = [];
  const unreadable: UnreadableHostEntries = { hosts: [], connectionsByServerId: new Map() };
  let movedConnectionPassword = false;
  for (const entry of stored) {
    const read = readStoredHost(entry);
    if (!read) {
      unreadable.hosts.push(entry);
      continue;
    }
    hosts.push(read.profile);
    if (read.unreadableConnections.length > 0) {
      unreadable.connectionsByServerId.set(read.profile.serverId, read.unreadableConnections);
    }
    movedConnectionPassword ||= read.movedConnectionPassword;
  }
  return { hosts, unreadable, movedConnectionPassword };
}

export function writeHostRegistry(
  hosts: HostProfile[],
  unreadable: UnreadableHostEntries,
): unknown[] {
  const savedServerIds = new Set(hosts.map((host) => host.serverId));
  const written: unknown[] = hosts.map((host) => {
    const kept = unreadable.connectionsByServerId.get(host.serverId);
    return kept ? { ...host, connections: [...host.connections, ...kept] } : host;
  });
  for (const entry of unreadable.hosts) {
    // A host this build saved again replaces the entry it couldn't read.
    const serverId = readStoredServerId(entry);
    if (serverId === null || !savedServerIds.has(serverId)) written.push(entry);
  }
  return written;
}

/** Drops the entries this build couldn't read for a host you removed. */
export function forgetUnreadableHost(
  unreadable: UnreadableHostEntries,
  serverId: string,
): UnreadableHostEntries {
  const connectionsByServerId = new Map(unreadable.connectionsByServerId);
  connectionsByServerId.delete(serverId);
  return {
    hosts: unreadable.hosts.filter((entry) => readStoredServerId(entry) !== serverId),
    connectionsByServerId,
  };
}

function readStoredServerId(entry: unknown): string | null {
  if (typeof entry !== "object" || entry === null || !("serverId" in entry)) return null;
  return typeof entry.serverId === "string" ? entry.serverId.trim() : null;
}

export function hostHasConnection(host: HostProfile, connection: HostConnection): boolean {
  return host.connections.some((existing) => hostConnectionEquals(existing, connection));
}

export function registryHasConnection(hosts: HostProfile[], connection: HostConnection): boolean {
  return hosts.some((host) => hostHasConnection(host, connection));
}
