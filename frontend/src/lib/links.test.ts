import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linksIn } from './links.ts';

test('finds a link the terminal wrapped, leaving the brackets out', () => {
  const rows = ['Verify (https:/', '/a.test/x?y=1&z', '=2)', ''];
  assert.deepEqual(linksIn(rows, 15, 4), [
    { url: 'https://a.test/x?y=1&z=2', start: { x: 9, y: 4 }, end: { x: 2, y: 6 } },
  ]);
  assert.deepEqual(linksIn(['http://a.test file:///etc/passwd'], 40, 1), []);
});
