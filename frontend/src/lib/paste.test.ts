import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHidden } from './paste.ts';

test('a paste the webview emptied is asked of the core', () => {
  const data = (files: number, text: string) => ({ files: { length: files }, getData: () => text });
  assert.equal(isHidden(data(0, '')), true); // what a copied screenshot looks like
  assert.equal(isHidden(data(0, 'oi')), false);
  assert.equal(isHidden(data(1, '')), false);
});
