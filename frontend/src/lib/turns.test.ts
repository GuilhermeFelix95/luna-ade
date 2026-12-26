import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerFooters, formatDuration, stamp } from './turns.ts';

const items = [
  { seq: 0, type: 'user', text: 'oi', at: 1 },
  { seq: 1, type: 'message', text: 'vou ver', at: 2 },
  { seq: 2, type: 'tool', at: 3 },
  { seq: 3, type: 'message', text: 'pronto', at: 4 },
  { seq: 4, type: 'user', text: 'e agora?', at: 5 },
  { seq: 5, type: 'message', text: 'fazendo', at: 6 },
];

test('one footer per finished answer, with all its text and duration', () => {
  assert.deepEqual(
    [...answerFooters(items, true)],
    [[3, { at: 4, text: 'vou ver\n\npronto', durationSec: 3 }]],
  );
  assert.deepEqual([...answerFooters(items, false).keys()], [3, 5]);
});

test('formatDuration formats seconds and minutes compactly', () => {
  assert.equal(formatDuration(8), '8s');
  assert.equal(formatDuration(60), '1m');
  assert.equal(formatDuration(84), '1m 24s');
});

test('stamp shows the date only for another day', () => {
  const now = new Date(2026, 11, 25, 15, 0);
  const at = (date: Date) => date.getTime() / 1000;
  assert.equal(stamp(at(new Date(2026, 11, 25, 14, 5)), now), '14:05');
  assert.equal(stamp(at(new Date(2026, 11, 24, 9, 0)), now), '24/12 09:00');
  assert.equal(stamp(0, now), '');
});
