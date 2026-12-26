import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as history from './history.ts';
import { moodOf } from '../mood.ts';

test('first prompt is visible with the thinking panther until history confirms it', () => {
  const first = history.pendingMessage('Olá');
  const pending = history.pendingFirst(first, []);
  assert.equal(pending?.text, 'Olá');
  assert.equal(moodOf('starting', pending ? [pending] : []), 'think');
  assert.equal(history.pendingFirst(first, [{ type: 'thought' }]), first);
  assert.equal(history.pendingFirst(first, [{ type: 'user' }]), null);
});
