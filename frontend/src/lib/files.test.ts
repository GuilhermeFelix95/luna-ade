import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkTarget, namesIn, withoutFolder } from './files.ts';
import { spans } from './markdown.ts';

test('finds the file names an agent writes', () => {
  assert.deepEqual(namesIn('criei docs/plano.md e `Makefile`. Fim.'), [
    'Makefile',
    'docs/plano.md',
  ]);
  assert.deepEqual(namesIn(withoutFolder('Write /a b/proj/x.go', '/a b/proj')), ['x.go']);
});

test('follows links between files without leaving the folder', () => {
  assert.equal(linkTarget('docs/plano.md', '../specs/api.md#rotas'), 'specs/api.md');
  assert.equal(linkTarget('docs/plano.md', 'outro.md'), 'docs/outro.md');
  assert.equal(linkTarget('plano.md', '../fora.md'), undefined);
  assert.equal(linkTarget('plano.md', '#topo'), undefined);
});

test('reads a relative link as a link to a file', () => {
  assert.equal(spans('[spec](specs/api.md)')[0].type, 'file');
  assert.equal(spans('[x](javascript:alert)')[0].type, 'text');
});
