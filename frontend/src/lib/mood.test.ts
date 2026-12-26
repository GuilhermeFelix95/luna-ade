import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moodOf } from './mood.ts';

test('the panther shows what the agent is doing', () => {
  const of = (status: string, ...types: string[]) =>
    moodOf(
      status,
      types.map((type) => ({ type })),
    );
  assert.equal(of('running', 'user'), 'think');
  assert.equal(of('running', 'user', 'thought'), 'think');
  assert.equal(of('running', 'user', 'tool'), 'work');
  assert.equal(of('waiting_approval', 'approval'), 'wait');
  assert.equal(of('idle', 'user', 'message'), 'idle');
  assert.equal(of('idle', 'user', 'error'), 'error');
  assert.equal(of('exited', 'error'), 'error');
  assert.equal(of('starting'), 'think');
});
