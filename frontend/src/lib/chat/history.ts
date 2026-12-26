import type { Attached, Item } from '../../../bindings/luna/internal/core';

const CACHE_LIMIT = 8;

// Keeps recently visited conversations in memory so switching back renders on
// the very first frame without a blank flash while refreshing from disk.
const historyCache = new Map<string, Item[]>();
const hasMoreCache = new Map<string, boolean>();
const existingCache = new Map<string, Record<string, string | undefined>>();

function setLRU<V>(map: Map<string, V>, key: string, value: V) {
  map.delete(key);
  map.set(key, value);
  if (map.size > CACHE_LIMIT) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

export function getCachedHistory(id: string): Item[] | undefined {
  return historyCache.get(id);
}

export function setCachedHistory(id: string, items: Item[]) {
  setLRU(historyCache, id, items);
}

export function getCachedHasMore(id: string): boolean {
  return hasMoreCache.get(id) ?? false;
}

export function setCachedHasMore(id: string, hasMore: boolean) {
  setLRU(hasMoreCache, id, hasMore);
}

export function getCachedExisting(id: string): Record<string, string | undefined> {
  return existingCache.get(id) ?? {};
}

export function setCachedExisting(id: string, known: Record<string, string | undefined>) {
  setLRU(existingCache, id, known);
}

export function pendingMessage(text: string, files: Attached[] = []): Item {
  return {
    seq: -1,
    type: 'user',
    text,
    files,
    resolved: false,
    at: Math.floor(Date.now() / 1000),
  } as Item;
}

// Plugins may rewrite the prompt before it reaches the agent.
export function pendingFirst(first: Item | undefined, items: readonly { type: string }[]) {
  return first && !items.some((item) => item.type === 'user') ? first : null;
}
