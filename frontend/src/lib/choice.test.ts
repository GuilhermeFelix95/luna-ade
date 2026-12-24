import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrowed } from './choice.ts';

test('arrows walk the choices and go around', () => {
  assert.equal(arrowed('ArrowRight', 0, 3), 1);
  assert.equal(arrowed('ArrowDown', 2, 3), 0);
  assert.equal(arrowed('ArrowLeft', 0, 3), 2);
  assert.equal(arrowed('Enter', 0, 3), undefined);
});
