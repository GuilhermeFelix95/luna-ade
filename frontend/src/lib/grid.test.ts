import assert from 'node:assert/strict';
import { test } from 'node:test';
import { added, alive, freeKey, projectOf, shown } from './grid.ts';

test('adds up to four panes and never the same one twice', () => {
  assert.deepEqual(added([], 'a', 'b'), ['a', 'b']);
  assert.deepEqual(added(['a', 'b'], 'a', 'b'), ['a', 'b']);
  assert.deepEqual(added(['a', 'b', 'c', 'd'], 'a', 'e'), ['a', 'b', 'c', 'd']);
});

test('a session takes the focused pane, or keeps its own', () => {
  assert.deepEqual(shown(['a', 'b'], 'b', 'c'), ['a', 'c']);
  assert.deepEqual(shown(['a', 'b'], 'b', 'a'), ['a', 'b']);
});

test('several new sessions of a project have keys of their own', () => {
  assert.equal(freeKey([], 'p'), 'p');
  assert.equal(freeKey(['p', 'p~2'], 'p'), 'p~3');
  assert.equal(projectOf('p~3'), 'p');
});

test('panes of what is gone or archived leave', () => {
  const sessions = [{ id: 'a' }, { id: 'b', archivedAt: 1 }];
  assert.deepEqual(alive(['a', 'b', 'p~2', 'gone'], sessions, ['p']), ['a', 'p~2']);
});
