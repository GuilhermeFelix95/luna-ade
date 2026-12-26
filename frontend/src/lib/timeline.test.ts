import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describe, timeline } from './timeline.ts';

const of = (title: string, input?: object | string) => {
  const step = describe({
    title,
    input: typeof input === 'object' ? JSON.stringify(input) : input,
  });
  return `${step.action} ${step.object}`.trim();
};

test('names what the agents really send', () => {
  assert.equal(
    of('File src/App.svelte', { Path: 'src/App.svelte', StartLine: 1 }),
    'read App.svelte',
  );
  assert.equal(of('File src/App.svelte', { Path: 'src/App.svelte' }), 'open App.svelte');
  assert.equal(of('Read a/store.go (from line 60)', { file_path: 'a/store.go' }), 'read store.go');
  assert.equal(of('cd frontend; npm test -- x'), 'test');
  assert.equal(of('OUT=/tmp/a; ls -la'), 'list');
  assert.equal(of('git log --oneline', { CommandLine: 'git log --oneline' }), 'run git log');
  assert.equal(of("cat << 'EOF' > /tmp/b/notes.md\nx\nEOF"), 'write notes.md');
  assert.equal(of('Run manage_task', { Action: 'status' }), 'use manage_task');
  assert.equal(of('luna-question: ask_question'), 'use ask_question');
  assert.equal(of('webfetch', { url: 'https://example.com/a' }), 'fetch example.com');
  assert.equal(of('run_command', { command: 'npm run build' }), 'build');
  assert.equal(of('Compact conversation'), 'other Compact conversation');
});

test('names the bare titles OpenCode sends', () => {
  assert.equal(of('read', { path: '/tmp/a/shot.png' }), 'read shot.png');
  assert.equal(of('write', { path: '/a/b.txt', content: 'ok' }), 'write b.txt');
  assert.equal(of('question', { questions: [{ question: 'Qual uso?' }] }), 'ask Qual uso?');
  assert.equal(
    of('execute', { code: 'return await tools["luna-question"].ask_question({})' }),
    'use ask_question',
  );
  assert.equal(of('execute', { code: 'return await tools.browser?.run?.({})' }), 'use run');
  assert.equal(of('execute'), 'use');
  assert.equal(of('shell', { cwd: '/a' }), 'run');
});

test('gathers each stretch of steps and joins repeated reads', () => {
  const read = (seq: number, file: string) => ({
    seq,
    type: 'tool',
    status: 'completed',
    title: `Read ${file}`,
  });
  const rows = timeline(
    [
      read(1, 'a'),
      read(2, 'a'),
      { seq: 3, type: 'plan' },
      read(4, 'b'),
      { seq: 5, type: 'message' },
      read(6, 'c'),
    ],
    ['plan'],
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.key]),
    [
      ['steps', 1],
      ['item', 5],
      ['steps', 6],
    ],
  );
  assert.deepEqual(rows[0].kind === 'steps' && rows[0].steps.map((s) => [s.seqs, s.count]), [
    [[1, 2], 2],
    [[4], 1],
  ]);
});
