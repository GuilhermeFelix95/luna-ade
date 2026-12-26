import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinOrder } from './projectPins.ts';
test('pins precede stable unpinned projects', () =>
  assert.deepEqual(
    pinOrder(
      ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      ['d', 'b'],
    ).map((p) => p.id),
    ['d', 'b', 'a', 'c'],
  ));
