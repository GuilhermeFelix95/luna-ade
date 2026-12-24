import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byRecentUse, matching } from './projects.ts';

const project = (id: string, createdAt: number) =>
  ({ id, name: id, path: `/code/${id}`, createdAt }) as never;

test('lists what was used last first and finds by name or folder', () => {
  const all = [project('api', 1), project('site', 2), project('novo', 3)];
  const sessions = [{ projectId: 'api', createdAt: 9 }] as never;
  assert.deepEqual(
    byRecentUse(all, sessions).map((p) => p.id),
    ['api', 'novo', 'site'],
  );
  assert.equal(matching(all, ' CODE/si ').length, 1);
  assert.equal(matching(all, 'nada').length, 0);
});
