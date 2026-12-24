import type { Preferences } from '../../bindings/luna/internal/app';
import { texts } from './texts.ts';

// Why the agent cannot be used yet, if it cannot.
export function blockedReason(agentId: string, preferences: Preferences | null): string {
  if (!preferences) return '';
  switch (agentId) {
    case 'codex-acp':
      if (!preferences.codex.path) return texts.errors.codex_not_found;
      return preferences.codexAdapter.path ? '' : texts.errors.codex_adapter_not_found;
    case 'opencode-acp':
      return preferences.openCode.path ? '' : texts.errors.opencode_not_found;
  }
  if (!preferences.claude.path) return texts.errors.agent_not_found;
  return preferences.adapter.path ? '' : texts.errors.adapter_not_found;
}

// Keeps the right panel usable and leaves room for the conversation.
export function panelWidth(wanted: number, window: number): number {
  return Math.round(Math.max(300, Math.min(wanted, window - 600)));
}

export function decodeBase64(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}

// Maps the stable error codes of specs/api.md to what the user reads.
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = Object.keys(texts.errors).find((c) => message.includes(c));
  return code ? texts.errors[code] : texts.failed(message);
}

interface Chunk {
  seq: number;
  data: string;
}

// Joins a snapshot with the chunks that arrived while it was being fetched:
// chunks are held until the snapshot, then only the newer ones are written.
export function joiner(write: (data: string) => void) {
  let held: Chunk[] | null = [];
  let last = 0;
  const push = (chunk: Chunk) => {
    if (held) {
      held.push(chunk);
    } else if (chunk.seq > last) {
      last = chunk.seq;
      write(chunk.data);
    }
  };
  const snapshot = (snap: Chunk) => {
    const queued = held ?? [];
    held = null;
    last = snap.seq;
    if (snap.data) write(snap.data);
    queued.forEach(push);
  };
  return { push, snapshot };
}

// Returns a new object for the changed session: see the test for why.
export function withStatus<T extends { id: string; status: string }>(
  items: T[],
  id: string,
  status: string,
): T[] {
  return items.map((s) => (s.id === id ? { ...s, status } : s));
}

// Puts an item in its place, ignoring a version older than the one shown.
export function mergeItem<T extends { seq: number; rev: number }>(items: T[], item: T): T[] {
  const at = items.findIndex((i) => i.seq >= item.seq);
  if (at < 0) return [...items, item];
  if (items[at].seq !== item.seq) return items.toSpliced(at, 0, item);
  return items[at].rev > item.rev ? items : items.toSpliced(at, 1, item);
}

// Turns a unified diff into lines to show, without git's header lines.
export function diffLines(diff: string, limit: number) {
  const all = diff.split('\n');
  const start = all.findIndex((l) => l.startsWith('@@'));
  const body = start < 0 ? [] : all.slice(start);
  if (body.at(-1) === '') body.pop();
  const kind = (l: string) =>
    l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : '';
  return {
    lines: body.slice(0, limit).map((text) => ({ text, kind: kind(text) })),
    cut: body.length > limit,
  };
}
