import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortTokens } from './tokens.ts';

test('shows context sizes in thousands or millions', () => {
  assert.equal(shortTokens(11_200), '11K');
  assert.equal(shortTokens(383_616), '384K');
  assert.equal(shortTokens(999_999), '1M');
  assert.equal(shortTokens(1_000_000), '1M');
  assert.equal(shortTokens(1_048_576), '1M');
  assert.equal(shortTokens(1_500_000), '1,5M');
});
