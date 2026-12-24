import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diskChange, editKey, unsavedFiles } from './edits.ts';

const draft = { text: 'b', saved: 'a', print: 'p1' };

test('tells what happened to a file being edited', () => {
  assert.equal(diskChange(draft, { kind: 'text', print: 'p1' }), '');
  assert.equal(diskChange(draft, { kind: 'text', print: 'p2' }), 'changed');
  assert.equal(diskChange(draft, { kind: 'gone', print: '' }), 'gone');
  assert.equal(diskChange(undefined, { kind: 'text', print: 'p2' }), '');
});

test('forgets the drafts of sessions that are gone', () => {
  const drafts = { [editKey('s1', 'a.md')]: draft, [editKey('s2', 'b.md')]: draft };
  assert.deepEqual(unsavedFiles(drafts, [{ id: 's1' }]), ['a.md']);
});
