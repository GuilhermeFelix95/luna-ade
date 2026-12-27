import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectStatus } from './projectStatus.ts';

test('o ícone do projeto avisa primeiro o que pede o usuário', () => {
  const of = (...status: string[]) => projectStatus(status.map((s) => ({ status: s })));
  assert.equal(of('idle', 'running', 'waiting_approval'), 'waiting');
  assert.equal(of('idle', 'starting'), 'running');
  assert.equal(of('idle', 'exited'), '');
});
