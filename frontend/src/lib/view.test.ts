import assert from 'node:assert/strict';
import { test } from 'node:test';
import { texts } from './texts.ts';
import {
  decodeBase64,
  errorText,
  joiner,
  applyItemDelta,
  mergeItem,
  mergeItems,
  withStatus,
  diffLines,
  reviewFiles,
  panelWidth,
  mentionAt,
  findCommands,
  insertCommand,
  dropMention,
  panelTab,
  tokenCount,
  resetTime,
  usageLevel,
  keepUsage,
  weekSpent,
} from './view.ts';

test('decodes raw bytes, keeping split UTF-8 sequences', () => {
  assert.deepEqual([...decodeBase64('w6E=')], [0xc3, 0xa1]);
  assert.deepEqual([...decodeBase64('ww==')], [0xc3]);
});

test('explains known error codes', () => {
  assert.equal(errorText(new Error('agent_not_found')), texts.errors.agent_not_found);
  assert.equal(errorText('no_commits'), texts.errors.no_commits);
  assert.match(errorText('boom'), /boom/);
});

test('joins history and live output without loss or repetition', () => {
  const out: string[] = [];
  const join = joiner((data) => out.push(data));
  join.push({ seq: 2, data: 'b' }); // already in the snapshot
  join.push({ seq: 3, data: 'c' });
  join.snapshot({ seq: 2, data: 'ab' });
  join.push({ seq: 4, data: 'd' });
  join.push({ seq: 4, data: 'd' });
  assert.deepEqual(out, ['ab', 'c', 'd']);
});

test('counts what a deletion destroys', () => {
  assert.match(
    texts.deleteBody('luna/x', 1, 2),
    /1 arquivo não commitado e 2 commits não enviados/,
  );
});

// The bindings return class instances, which Svelte's $state does not track:
// a status change must produce a new object or the UI never redraws.
test('a status change replaces the session object', () => {
  class Session {
    id: string;
    status = 'starting';
    constructor(id: string) {
      this.id = id;
    }
  }
  const [a, b] = [new Session('a'), new Session('b')];
  const next = withStatus([a, b], 'b', 'running');
  assert.notEqual(next[1], b);
  assert.deepEqual({ ...next[1] }, { id: 'b', status: 'running' });
  assert.equal(next[0], a);
});

test('conversation items keep their order and newest version', () => {
  const item = (seq: number, rev: number) => ({ seq, rev });
  let items = [item(0, 1), item(2, 1)];
  items = mergeItem(items, item(1, 1));
  items = mergeItem(items, item(2, 3));
  items = mergeItem(items, item(2, 2)); // stale history arriving after the event
  items = mergeItem(items, item(3, 1));
  assert.deepEqual(items, [item(0, 1), item(1, 1), item(2, 3), item(3, 1)]);
});

test('a diff is shown without headers, with each line classified', () => {
  const diff = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n---old\n+++new\n same\n';
  const { lines, added, removed, cut } = diffLines(diff, 10);
  assert.deepEqual(
    lines.map((l) => l.kind),
    ['hunk', 'del', 'add', ''],
  );
  assert.equal(lines[0].range, '@@ -1 +1 @@');
  assert.equal(lines[1].oldNo, 1);
  assert.equal(lines[2].newNo, 1);
  assert.equal(lines[3].oldNo, 2);
  assert.equal(lines[3].newNo, 2);
  assert.equal(added, 1);
  assert.equal(removed, 1);
  assert.equal(cut, false);
  assert.equal(diffLines(diff, 2).cut, true);
  assert.deepEqual(diffLines('Binary files differ\n', 10).lines, []);
});

test('the right panel keeps a usable width and leaves room for the conversation', () => {
  assert.equal(panelWidth(380, 1280), 380);
  assert.equal(panelWidth(100, 1280), 300);
  assert.equal(panelWidth(900, 1280), 680);
  assert.equal(panelWidth(900, 500), 300);
});

test('@ opens the commands where the caret is, and inserts the chosen one', () => {
  assert.deepEqual(mentionAt('use @cra', 8), { start: 4, query: 'cra' });
  assert.equal(mentionAt('mail a@b', 8), null);
  assert.equal(mentionAt('@craft tela', 11), null);
  const commands = [{ name: 'code-review' }, { name: 'review' }, { name: 'tdd' }];
  assert.deepEqual(
    findCommands(commands, 'rev').map((c) => c.name),
    ['review', 'code-review'],
  );
  assert.deepEqual(insertCommand('use @cra agora', 4, 8, 'craft'), {
    text: 'use @craft agora',
    caret: 11,
  });
});

test('writes token counts and reset times', () => {
  assert.equal(tokenCount(61_700_000).replace(/\s/g, ' '), '61,7 mi');
  const now = new Date(2026, 11, 24, 14, 0);
  const seconds = (d: Date) => d.getTime() / 1000;
  assert.equal(resetTime(seconds(new Date(2026, 11, 24, 17, 50)), now), 'às 17:50');
  assert.equal(resetTime(seconds(new Date(2026, 11, 29, 13, 0)), now), 'ter, 29/12 às 13:00');
  assert.deepEqual([79, 80, 100].map(usageLevel), ['', 'high', 'full']);
});

test('keeps the known usage when a later query fails', () => {
  const known = { error: '', n: 1 };
  const failed = { error: 'failed', n: 0 };
  assert.equal(keepUsage(known, failed), known);
  assert.equal(keepUsage(undefined, failed), failed);
  assert.equal(keepUsage(known, { error: 'login', n: 0 }).error, 'login');
});

test('notes a spent week only under its own group', () => {
  const week = 10080;
  const windows = [
    { group: 'gemini', minutes: week, percent: 100 },
    { group: 'other', minutes: week, percent: 60 },
    { group: 'other', minutes: 300, percent: 20 },
  ];
  assert.deepEqual(
    windows.map((_, i) => weekSpent(windows, i)),
    [true, false, false],
  );
});

test('a command that only runs leaves no mention behind', () => {
  assert.deepEqual(dropMention('feito @nota', 6, 11), { text: 'feito ', caret: 6 });
});

test('the panel shows a tab that exists, or the changes', () => {
  assert.equal(panelTab('notas 0', ['notas 0'], true), 'notas 0');
  assert.equal(panelTab('notas 0', [], true), 'diff'); // the plugin was turned off
  assert.equal(panelTab('term', [], true), 'term');
  assert.equal(panelTab('term', [], false), 'diff'); // terminal sessions have no second one
});

test("Luna's own commands always open the list", () => {
  const list = [
    { name: 'compact' },
    { name: 'alpha' },
    { name: 'luna-plugin' },
    { name: 'luna-browser' },
    { name: 'luna-plan' },
  ];
  assert.deepEqual(
    findCommands(list, '').map((c) => c.name),
    ['luna-browser', 'luna-plan', 'luna-plugin', 'alpha', 'compact'],
  );
  assert.equal(findCommands(list, 'com')[0].name, 'compact');
  assert.equal(findCommands(list, 'luna-p')[0].name, 'luna-plan');
});

test('mergeItems merges in seq order and keeps reference when unchanged', () => {
  const base = [
    { seq: 2, rev: 1, text: 'b' },
    { seq: 4, rev: 2, text: 'd' },
  ];
  assert.equal(mergeItems(base, [{ seq: 2, rev: 1, text: 'stale' }]), base);
  assert.deepEqual(
    mergeItems(base, [
      { seq: 1, rev: 0, text: 'a' },
      { seq: 2, rev: 2, text: 'b2' },
      { seq: 5, rev: 0, text: 'e' },
    ]),
    [
      { seq: 1, rev: 0, text: 'a' },
      { seq: 2, rev: 2, text: 'b2' },
      { seq: 4, rev: 2, text: 'd' },
      { seq: 5, rev: 0, text: 'e' },
    ],
  );
});

test('review groups preserve directory order and exclude accepted and committed files from pending', () => {
  const files = [
    { path: 'src/a.ts' },
    { path: 'a.ts', committed: true },
    { path: 'src/b.ts', accepted: true },
  ];
  const { groups, pending } = reviewFiles(files);
  assert.deepEqual([...groups.keys()], ['src', '']);
  assert.deepEqual(groups.get('src'), [files[0], files[2]]);
  assert.equal(pending, 1);
});

test('applyItemDelta appends consecutive deltas and detects missed revisions', () => {
  type T = { seq: number; rev: number; type: string; text: string };
  let list: T[] = [];
  let r = applyItemDelta(list, { seq: 1, rev: 1, type: 'message', offset: 0, text: 'Olá ' });
  assert.equal(r.gap, false);
  list = r.items;
  assert.equal(list[0].text, 'Olá ');

  r = applyItemDelta(list, { seq: 1, rev: 2, type: 'message', offset: 5, text: 'mundo!' });
  assert.equal(r.gap, false);
  list = r.items;
  assert.equal(list[0].text, 'Olá mundo!');

  // Stale delta is ignored.
  r = applyItemDelta(list, { seq: 1, rev: 2, type: 'message', offset: 5, text: 'dup' });
  assert.equal(r.gap, false);
  assert.equal(r.items[0].text, 'Olá mundo!');

  // Skipped rev signals gap so caller resyncs via HistoryPage.
  r = applyItemDelta(list, { seq: 1, rev: 4, type: 'message', offset: 12, text: 'tail' });
  assert.equal(r.gap, true);

  // Missing item with non-zero offset signals gap.
  r = applyItemDelta([], { seq: 2, rev: 2, type: 'message', offset: 10, text: 'tail' });
  assert.equal(r.gap, true);
});
