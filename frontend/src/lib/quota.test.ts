import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quotaParts } from './quota.ts';
import { compactTokens } from './tokens.ts';

test('shows the short windows of a provider with their colour', () => {
  const windows = [
    { minutes: 300, percent: 94.4 },
    { minutes: 10_080, percent: 38.4 },
    { minutes: 43_200, percent: 19 },
  ];
  assert.deepEqual(quotaParts(windows), [
    { text: '5h 94%', level: 'high' },
    { text: '7d 38%', level: '' },
  ]);
  assert.deepEqual(quotaParts([]), []);
});

test('shortens the tokens of a session', () => {
  assert.equal(compactTokens(819), '819');
  assert.equal(compactTokens(2819), '2,8k');
  assert.equal(compactTokens(1_250_000), '1,3M');
});
