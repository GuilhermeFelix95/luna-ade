import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepSummary } from './prep.ts';

test('the preparation is told in a few words', () => {
  assert.equal(prepSummary(0, ''), '');
  assert.equal(prepSummary(1, ''), '1 arquivo');
  assert.equal(prepSummary(2, 'pnpm install'), '2 arquivos · pnpm install');
  assert.equal(prepSummary(0, 'npm ci'), 'npm ci');
});
