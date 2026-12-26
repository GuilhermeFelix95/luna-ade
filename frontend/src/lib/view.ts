import type { Preferences } from '../../bindings/luna/internal/app';
import { texts } from './texts.ts';

// Why the agent cannot be used yet, if it cannot.
export function blockedReason(agentId: string, preferences: Preferences | null): string {
  if (!preferences) return '';
  switch (agentId) {
    case 'luna-native':
      return preferences.lunaReady ? '' : 'Configure um provedor de API nas configurações.';
    case 'codex-acp':
      if (!preferences.codex.path) return texts.errors.codex_not_found;
      return preferences.codexAdapter.path ? '' : texts.errors.codex_adapter_not_found;
    case 'opencode-acp':
      return preferences.openCode.path ? '' : texts.errors.opencode_not_found;
    case 'antigravity-acp':
      return preferences.antigravity.path ? '' : texts.errors.antigravity_not_found;
  }
  if (!preferences.claude.path) return texts.errors.agent_not_found;
  return preferences.adapter.path ? '' : texts.errors.adapter_not_found;
}

// The session's agent is a CLI running in a terminal.
export const isTerminal = (agentId: string) => agentId.endsWith('-terminal');

// The same provider, opened as its CLI.
export const terminalAgent = (provider: string) => provider.replace(/(-acp)?$/, '-terminal');

// A terminal only needs the CLI itself, not the chat adapter.
export function missingCli(provider: string, preferences: Preferences | null): string {
  if (!preferences) return '';
  if (provider === 'luna-native') return 'O agente Luna não possui CLI.';
  if (provider === 'claude-acp') return preferences.claude.path ? '' : texts.errors.agent_not_found;
  if (provider === 'codex-acp') return preferences.codex.path ? '' : texts.errors.codex_not_found;
  return blockedReason(provider, preferences);
}

// The key of the provider's login state in the settings.
export const connectionKey = (provider: string) =>
  ({ 'codex-acp': 'codex', 'opencode-acp': 'openCode', 'antigravity-acp': 'antigravity' })[
    provider
  ] ?? 'claude';

export type Provider = keyof typeof texts.providers;
export const providerIds = Object.keys(texts.providers) as Provider[];

// The providers to list; the ones that cannot be used yet offer their setup.
export function providerEntries(preferences: Preferences | null, blocked = blockedReason) {
  return providerIds
    .filter((id) => blocked !== missingCli || id !== 'luna-native')
    .map((id) => ({
      id,
      name: texts.providers[id],
      off: !!blocked(id, preferences),
    }));
}

// Keeps the right panel usable and leaves room for the conversation.
export function panelWidth(wanted: number, window: number): number {
  return Math.round(Math.max(300, Math.min(wanted, window - 600)));
}

// The "@name" being typed just before the caret.
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const m = /(?:^|\s)@([\w:.-]*)$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[1].length - 1, query: m[1] } : null;
}

// The box without the mention being typed, for a command that only runs.
export function dropMention(text: string, start: number, caret: number) {
  return { text: text.slice(0, start) + text.slice(caret), caret: start };
}

// Names that start with what was typed come first; among them, Luna's own.
export function findCommands<T extends { name: string }>(commands: T[], query: string): T[] {
  const q = query.toLowerCase();
  const isOfficial = (name: string) => name.toLowerCase().startsWith('luna-');
  const rank = (c: T) => (c.name.toLowerCase().startsWith(q) ? (isOfficial(c.name) ? -1 : 0) : 1);
  return commands
    .filter((c) => c.name.toLowerCase().includes(q))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function insertCommand(text: string, start: number, caret: number, name: string) {
  const before = text.slice(0, start);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const head = `${before}${lead}@${name} `;
  return { text: head + text.slice(caret).replace(/^ /, ''), caret: head.length };
}

export function decodeBase64(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}

// Maps the stable error codes of specs/api.md to what the user reads.
// plain is for errors already written to be read, such as the browser's.
export function errorText(error: unknown, plain: (m: string) => string = texts.failed): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = Object.keys(texts.errors).find((c) => message.includes(c));
  return code ? texts.errors[code] : plain(message);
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

export interface TextDelta {
  seq: number;
  rev: number;
  type: string;
  at?: number;
  offset: number;
  text: string;
}

// Applies an incremental streaming delta to items. Reports gap=true when an
// earlier revision was missed so the caller can resync via HistoryPage.
export function applyItemDelta<
  T extends { seq: number; rev: number; type: string; at?: number; text?: string },
>(items: T[], delta: TextDelta): { items: T[]; gap: boolean } {
  const at = items.findIndex((i) => i.seq >= delta.seq);
  if (at < 0 || items[at].seq !== delta.seq) {
    if (delta.offset !== 0) return { items, gap: true };
    const created = {
      seq: delta.seq,
      rev: delta.rev,
      type: delta.type,
      at: delta.at ?? 0,
      text: delta.text,
    } as T;
    return {
      items: at < 0 ? [...items, created] : items.toSpliced(at, 0, created),
      gap: false,
    };
  }
  const existing = items[at];
  if (delta.rev <= existing.rev) return { items, gap: false };
  if (delta.offset === 0) {
    return {
      items: items.toSpliced(at, 1, { ...existing, rev: delta.rev, text: delta.text }),
      gap: false,
    };
  }
  if (delta.rev !== existing.rev + 1) {
    return { items, gap: true };
  }
  return {
    items: items.toSpliced(at, 1, {
      ...existing,
      rev: delta.rev,
      text: (existing.text ?? '') + delta.text,
    }),
    gap: false,
  };
}

// Merges two seq-sorted item lists in O(n + m), returning current unchanged
// when no new or newer item was introduced (avoids redundant Svelte renders).
export function mergeItems<T extends { seq: number; rev: number }>(
  current: T[],
  incoming: T[],
): T[] {
  if (!incoming.length) return current;
  if (!current.length) return incoming;
  let i = 0;
  let j = 0;
  let changed = false;
  const out: T[] = [];
  while (i < current.length && j < incoming.length) {
    const a = current[i];
    const b = incoming[j];
    if (a.seq < b.seq) {
      out.push(a);
      i++;
    } else if (b.seq < a.seq) {
      out.push(b);
      changed = true;
      j++;
    } else {
      if (b.rev > a.rev) {
        out.push(b);
        changed = true;
      } else {
        out.push(a);
      }
      i++;
      j++;
    }
  }
  while (i < current.length) out.push(current[i++]);
  if (j < incoming.length) {
    changed = true;
    while (j < incoming.length) out.push(incoming[j++]);
  }
  return changed ? out : current;
}

// The tab of the right panel to show: the one last asked for, if it is there.
export function panelTab(wanted: string, plugins: string[], hasShell: boolean) {
  return wanted === 'files' ||
    wanted === 'visuals' ||
    wanted === 'worktrees' ||
    (wanted === 'term' && hasShell) ||
    plugins.includes(wanted)
    ? wanted
    : 'diff';
}

export interface DiffLine {
  text: string;
  kind: 'add' | 'del' | 'hunk' | '';
  oldNo?: number;
  newNo?: number;
  sign: '+' | '-' | ' ';
  code: string;
  range?: string;
  context?: string;
}

const hunkRe = /^(@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@)\s*(.*)$/;

// Turns a unified diff into structured lines with line numbers, without git's headers.
export function diffLines(diff: string, limit: number) {
  const all = diff.split('\n');
  const start = all.findIndex((l) => l.startsWith('@@'));
  const body = start < 0 ? [] : all.slice(start);
  if (body.at(-1) === '') body.pop();
  let oldNo = 0;
  let newNo = 0;
  let added = 0;
  let removed = 0;
  const lines: DiffLine[] = [];
  for (let i = 0; i < body.length; i++) {
    const text = body[i];
    const h = hunkRe.exec(text);
    if (h) {
      oldNo = parseInt(h[2], 10);
      newNo = parseInt(h[3], 10);
      if (i < limit) {
        lines.push({ text, kind: 'hunk', sign: ' ', code: '', range: h[1], context: h[4] });
      }
    } else if (text.startsWith('+')) {
      added++;
      if (i < limit) {
        lines.push({ text, kind: 'add', newNo, sign: '+', code: text.slice(1) });
      }
      newNo++;
    } else if (text.startsWith('-')) {
      removed++;
      if (i < limit) {
        lines.push({ text, kind: 'del', oldNo, sign: '-', code: text.slice(1) });
      }
      oldNo++;
    } else if (text.startsWith('@@')) {
      if (i < limit) lines.push({ text, kind: 'hunk', sign: ' ', code: '', range: text });
    } else {
      if (i < limit) {
        lines.push({
          text,
          kind: '',
          oldNo,
          newNo,
          sign: ' ',
          code: text.startsWith(' ') ? text.slice(1) : text,
        });
      }
      oldNo++;
      newNo++;
    }
  }
  return {
    lines,
    added,
    removed,
    cut: body.length > limit,
  };
}

export function splitPath(path: string): { dir: string; base: string } {
  const at = path.lastIndexOf('/');
  return at < 0
    ? { dir: '', base: path }
    : { dir: path.slice(0, at + 1), base: path.slice(at + 1) };
}

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
export const tokenCount = (n: number) => compact.format(n);

/** When a limit ends: "às 17:50" today, "ter, 29/12 às 13:00" later. */
export function resetTime(seconds: number, now = new Date()) {
  const at = new Date(seconds * 1000);
  const time = at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (at.toDateString() === now.toDateString()) return `às ${time}`;
  const week = at.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const day = at.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return `${week}, ${day} às ${time}`;
}

/** Whether limit i ends a group whose week is spent, leaving no shorter limit. */
export function weekSpent(
  windows: { group?: string; minutes: number; percent: number }[],
  i: number,
) {
  const { group } = windows[i];
  if (!group || windows[i + 1]?.group === group) return false;
  const own = windows.filter((w) => w.group === group);
  return own.length === 1 && own[0].minutes >= 10080 && own[0].percent >= 100;
}

/** Colour of a usage bar. */
export const usageLevel = (percent: number) =>
  percent >= 100 ? 'full' : percent >= 80 ? 'high' : '';

/** A query that failed keeps the numbers already known; a lost login does not. */
export const keepUsage = <T extends { error: string }>(known: T | undefined, next: T) =>
  next.error === 'failed' && known && !known.error ? known : next;

export function reviewFiles<T extends { path: string; accepted?: boolean; committed?: boolean }>(
  files: readonly T[],
) {
  const groups = new Map<string, T[]>();
  let pending = 0;
  for (const file of files) {
    const folder = splitPath(file.path).dir.slice(0, -1);
    const group = groups.get(folder);
    if (group) group.push(file);
    else groups.set(folder, [file]);
    if (!file.accepted && !file.committed) pending++;
  }
  return { groups, pending };
}
