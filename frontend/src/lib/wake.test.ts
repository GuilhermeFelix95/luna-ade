import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waker } from './wake.ts';

test('typing asks for the agent once in a while, not at every key', () => {
  let asked = 0;
  const wake = waker(() => Promise.resolve(asked++), 100);
  wake(0);
  wake(50);
  wake(100);
  assert.equal(asked, 2);
});

test('rapid input events do not disable throttling', () => {
  let count = 0;
  const wake = waker(async () => {
    count++;
  });
  for (let i = 0; i < 100; i++) Reflect.apply(wake, null, [new Event('input')]);
  assert.equal(count, 1, 'wake calls for 100 input events');
});
