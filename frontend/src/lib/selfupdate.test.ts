import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failure, megabytes } from './selfupdate.ts';

test('an update failure shows only the message', () => {
  const wrapped = new Error('{"message":"download cancelado","kind":"RuntimeError"}');
  assert.equal(failure(wrapped), 'Download cancelado');
  assert.equal(failure('o download falhou'), 'O download falhou');
  assert.equal(megabytes(7_040_000), '7,0');
});
