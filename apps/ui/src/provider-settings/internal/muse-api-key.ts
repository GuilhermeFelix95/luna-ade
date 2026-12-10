import type { MutableDaemonConfigPatch } from "@getluna/protocol/messages";

const MUSE_PROVIDER_ID = "muse";
const MUSE_API_KEY_ENV = "META_API_KEY";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Whether a non-empty key is set. The value itself is never read into the UI. */
export function isMuseApiKeyConfigured(
  config: { providers?: unknown } | null | undefined,
): boolean {
  const providers = config?.providers;
  const provider = isRecord(providers) ? providers[MUSE_PROVIDER_ID] : undefined;
  const env = isRecord(provider) ? provider.env : undefined;
  const value = isRecord(env) ? env[MUSE_API_KEY_ENV] : undefined;
  return typeof value === "string" && value.trim().length > 0;
}

/** The patch that sets the key. `patchConfig` merges `env`, so other variables stay. */
export function museApiKeyPatch(key: string): MutableDaemonConfigPatch {
  return { providers: { [MUSE_PROVIDER_ID]: { env: { [MUSE_API_KEY_ENV]: key.trim() } } } };
}

/** The patch cannot delete a key, so removing writes an empty one, which Muse reads as no key. */
export function museApiKeyRemovalPatch(): MutableDaemonConfigPatch {
  return museApiKeyPatch("");
}
