import { test } from 'node:test';
import assert from 'node:assert/strict';
import { families, moveParents } from './families.ts';
test('children follow their parent, collapse and survive its removal', () => {
  const a = { id: 'a', branch: '', archivedAt: 0 },
    b = { ...a, id: 'b', branch: 'feat' };
  assert.deepEqual(families([b, a], () => a.id, {}).rows, [a, b]);
  assert.deepEqual(families([b, a], () => a.id, { a: true }).rows, [a]);
  assert.deepEqual(families([b], () => a.id, {}).rows, [b]);
});

test('old links move to the database once', async () => {
  const stored = new Map([
    ['luna:parent:b', 'a'],
    ['luna:parent:c', 'gone'],
  ]);
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    removeItem: (key: string) => void stored.delete(key),
  };
  const saved: string[] = [];
  const list = ['a', 'b', 'c'].map((id) => ({ id, parentId: '' }));
  const moved = await moveParents(list, storage, async (id, parent) => {
    if (parent === 'gone') throw new Error('not_found');
    saved.push(id + '>' + parent);
  });
  assert.equal(moved, true);
  assert.deepEqual(saved, ['b>a']);
  assert.equal(stored.size, 0);
});
