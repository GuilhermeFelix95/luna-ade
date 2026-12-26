import assert from 'node:assert/strict';
import { test } from 'node:test';
import { turnActivity } from './activity.ts';

const item = (seq: number, type: string) => ({ seq, type });

test('each finished answer gets what was done in its turn; the running one is live', () => {
  const items = [
    item(0, 'user'),
    item(1, 'thought'),
    item(2, 'tool'),
    item(3, 'message'),
    item(4, 'tool'),
    item(5, 'plan'), // hidden in a single session: nothing may hang from it
    item(6, 'user'),
    item(7, 'tool'),
    item(8, 'user'),
    item(9, 'message'),
    item(10, 'tool'),
  ];
  const seqs = (list: { seq: number }[]) => list.map((i) => i.seq);
  const { done, live } = turnActivity(items, true);

  assert.deepEqual(seqs(live), [10]);
  assert.deepEqual([...done.keys()], [3, 6]); // a turn of steps only hangs from the request
  assert.deepEqual(seqs(done.get(3)!.steps), [1, 2, 4]);
  assert.equal(done.get(3)!.end, 5);
  assert.deepEqual(seqs(done.get(6)!.steps), [7]);

  const ended = turnActivity(items, false);
  assert.deepEqual(ended.live, []);
  assert.deepEqual(seqs(ended.done.get(9)!.steps), [10]);
});
