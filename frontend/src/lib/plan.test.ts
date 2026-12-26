import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestPlan, stepsDone } from './plan.ts';

test('the newest plan wins and its finished steps are counted', () => {
  const old = [{ content: 'a', status: 'completed' }];
  const now = [
    { content: 'b', status: 'completed' },
    { content: 'c', status: 'in_progress' },
    { content: 'd', status: 'pending' },
  ];
  const items = [
    { type: 'plan', entries: old },
    { type: 'user' },
    { type: 'plan', entries: now },
    { type: 'message' },
  ];
  assert.equal(latestPlan(items), now);
  assert.equal(stepsDone(now), 1);
  assert.equal(latestPlan([{ type: 'user' }, { type: 'plan', entries: [] }]), undefined);
});
