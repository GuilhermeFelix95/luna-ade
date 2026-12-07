import {
  buildDirectConnectionUri,
  normalizeDirectConnectionHost,
  type DirectConnectionHostLabels,
} from "@/components/direct-connection-host";
import {
  parseConnectionUri,
  serializeConnectionUri,
} from "@/utils/daemon-endpoints";

/**
 * What the Direct connection step holds. The mode is the input: a hidden mode keeps no values,
 * so Connect can only read what the user sees.
 */
export type DirectConnectionInput = DirectConnectionForm | DirectConnectionUri;

export type DirectConnectionMode = DirectConnectionInput["mode"];

export interface DirectConnectionForm {
  mode: "form";
  host: string;
  port: string;
  useTls: boolean;
  password: string;
}

export interface DirectConnectionUri {
  mode: "uri";
  uri: string;
  /** The password a host asked for after Connect. Null until a host rejects the connection. */
  prompt: { host: string; password: string } | null;
}

export type ResolvedDirectConnection = {
  kind: "direct";
  uri: string;
  endpoint: string;
  useTls: boolean;
  password?: string;
};

const DEFAULT_PORT = "6767";
const TCP_URI_PATTERN = /^tcp:\/\//i;

export function openDirectConnection(): DirectConnectionForm {
  return { mode: "form", host: "", port: DEFAULT_PORT, useTls: false, password: "" };
}

/** Converts the input to the other mode. */
export function switchMode(
  input: DirectConnectionInput,
  mode: DirectConnectionMode,
): DirectConnectionInput {
  if (input.mode === mode) return input;
  if (input.mode === "form") return { mode: "uri", uri: formToUri(input), prompt: null };
  if (!canSwitchToForm(input)) return input;
  return uriToForm(input.uri);
}

export function canSwitchToForm(_input: DirectConnectionInput): boolean {
  return true;
}

export function editForm(
  input: DirectConnectionInput,
  fields: Partial<Omit<DirectConnectionForm, "mode" | "host">>,
): DirectConnectionInput {
  if (input.mode !== "form") return input;
  return { ...input, ...fields };
}

/** A URI typed or pasted into Host moves to URI mode, where its query values count. */
export function editHost(input: DirectConnectionInput, text: string): DirectConnectionInput {
  if (input.mode !== "form") return input;
  if (looksLikeUri(text)) return { mode: "uri", uri: text.trim(), prompt: null };
  return { ...input, host: text };
}

/** Editing the URI to point at another host drops the password typed for the previous one. */
export function editUri(input: DirectConnectionInput, text: string): DirectConnectionInput {
  if (input.mode !== "uri") return input;
  const target = uriHostLabel(text);
  const prompt = input.prompt && target && target !== input.prompt.host ? null : input.prompt;
  return { mode: "uri", uri: text, prompt };
}

export function promptForPassword(input: DirectConnectionInput): DirectConnectionInput {
  if (input.mode !== "uri" || input.prompt) return input;
  return { ...input, prompt: { host: uriHostLabel(input.uri) ?? "host", password: "" } };
}

export function editPromptPassword(
  input: DirectConnectionInput,
  password: string,
): DirectConnectionInput {
  if (input.mode !== "uri" || !input.prompt) return input;
  return { ...input, prompt: { ...input.prompt, password } };
}

/** What Connect dials. Throws the validation error to show when the input cannot connect. */
export function resolveConnection(
  input: DirectConnectionInput,
  labels: DirectConnectionHostLabels,
): ResolvedDirectConnection {
  if (input.mode === "form") {
    return resolveTcpUri(buildDirectConnectionUri(input, labels));
  }
  const uri = input.uri.trim();
  const promptPassword = input.prompt?.password || undefined;
  return resolveTcpUri(uri, promptPassword);
}

function resolveTcpUri(uri: string, passwordOverride?: string): ResolvedDirectConnection {
  const parsed = parseConnectionUri(uri);
  const password = passwordOverride ?? parsed.password;
  return {
    kind: "direct",
    uri: serializeConnectionUri(parsed),
    endpoint: parsed.isIpv6 ? `[${parsed.host}]:${parsed.port}` : `${parsed.host}:${parsed.port}`,
    useTls: parsed.useTls,
    ...(password ? { password } : {}),
  };
}

function looksLikeUri(text: string): boolean {
  return TCP_URI_PATTERN.test(text.trim());
}

// Built as text, not through the strict serializer, so an invalid port carries over and Connect
// reports it instead of the switch failing.
function formToUri(input: DirectConnectionForm): string {
  const normalized = normalizeDirectConnectionHost(input.host);
  if (!normalized.host) return "";
  const host = normalized.isIpv6 ? `[${normalized.host}]` : normalized.host;
  const port = normalized.port ?? input.port.trim();
  const query = new URLSearchParams();
  if (input.useTls) query.set("ssl", "true");
  if (input.password) query.set("password", input.password);
  const search = query.toString();
  return `tcp://${host}:${port}${search ? `?${search}` : ""}`;
}

function uriToForm(uri: string): DirectConnectionForm {
  const address = splitUri(uri);
  if (!address.host) return openDirectConnection();
  return {
    mode: "form",
    host: address.host,
    port: address.port ?? DEFAULT_PORT,
    useTls: address.query.get("ssl") === "true",
    password: address.query.get("password") ?? "",
  };
}

function uriHostLabel(uri: string): string | null {
  const trimmed = uri.trim();
  const address = splitUri(trimmed);
  if (!address.host || !address.port) return null;
  return address.isIpv6 ? `[${address.host}]:${address.port}` : `${address.host}:${address.port}`;
}

const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
const BRACKETED_IPV6_PATTERN = /^\[([^\]]*)\](?::(.*))?$/;

/** Lenient split of a typed URI. Keeps an invalid port as text instead of rejecting it. */
function splitUri(uri: string): {
  host: string;
  port: string | null;
  isIpv6: boolean;
  query: URLSearchParams;
} {
  const rest = uri.trim().replace(SCHEME_PATTERN, "");
  const queryIndex = rest.indexOf("?");
  const query = new URLSearchParams(
    queryIndex === -1 ? "" : rest.slice(queryIndex + 1).split("#")[0],
  );
  const authority = rest.split(/[/?#]/)[0] ?? "";

  const bracketed = BRACKETED_IPV6_PATTERN.exec(authority);
  if (bracketed) {
    return { host: bracketed[1] ?? "", port: bracketed[2] || null, isIpv6: true, query };
  }
  const parts = authority.split(":");
  if (parts.length === 2) {
    return { host: parts[0] ?? "", port: parts[1] || null, isIpv6: false, query };
  }
  return { host: authority, port: null, isIpv6: parts.length > 2, query };
}
