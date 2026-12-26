// Wails wraps a Go error in JSON: only its message is for the person.
export function failure(error: unknown): string {
  let text = error instanceof Error ? error.message : String(error);
  try {
    text = (JSON.parse(text) as { message?: string }).message ?? text;
  } catch {
    // already plain text
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1).replace('.', ',');

const LAST_SEEN_VERSION_KEY = 'luna.lastSeenVersion';

// Returns true only when the user upgraded from a previously seen version.
// On first run (no stored version), records the current version and returns false.
export function shouldShowWhatsNew(
  currentVersion: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage,
): boolean {
  const version = currentVersion.trim();
  if (!version || !storage) return false;
  const lastSeen = storage.getItem(LAST_SEEN_VERSION_KEY)?.trim() ?? '';
  if (!lastSeen) {
    storage.setItem(LAST_SEEN_VERSION_KEY, version);
    return false;
  }
  return lastSeen !== version;
}

export function markVersionSeen(
  version: string,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
) {
  const clean = version.trim();
  if (!clean) return;
  storage?.setItem(LAST_SEEN_VERSION_KEY, clean);
}
