import { test } from 'node:test';
import assert from 'node:assert/strict';
import { families } from './families.ts';
test('children follow their parent, collapse and survive its removal', () => {
  const a = { id: 'a', branch: '', archivedAt: 0 },
    b = { ...a, id: 'b', branch: 'feat' };
  assert.deepEqual(families([b, a], () => a.id, {}).rows, [a, b]);
  assert.deepEqual(families([b, a], () => a.id, { a: true }).rows, [a]);
  assert.deepEqual(families([b], () => a.id, {}).rows, [b]);
});
