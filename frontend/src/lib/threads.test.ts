import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visibleThreads } from './threads.ts';

test('a long project shows five sessions, never hiding one that matters', () => {
  const list = Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, status: 'idle' }));
  list[7].status = 'waiting_approval';
  const ids = (shown: typeof list) => shown.map((s) => s.id).join();

  assert.equal(ids(visibleThreads(list, '8', false)), '0,1,2,3,4,7,8');
  assert.equal(visibleThreads(list, '8', true).length, 9);
  assert.equal(visibleThreads(list.slice(0, 5), '', false).length, 5);
  // One more than the limit is shown: a button to reveal one row is no gain.
  assert.equal(visibleThreads(list.slice(0, 6), '', false).length, 6);
});
