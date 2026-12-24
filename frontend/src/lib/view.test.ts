import assert from 'node:assert/strict';
import { test } from 'node:test';
import { texts } from './texts.ts';
import { decodeBase64, folderName, startErrorText } from './view.ts';

test('decodes raw bytes, keeping split UTF-8 sequences', () => {
  assert.deepEqual([...decodeBase64('w6E=')], [0xc3, 0xa1]);
  assert.deepEqual([...decodeBase64('ww==')], [0xc3]);
});

test('takes the folder name from a path', () => {
  assert.equal(folderName('/home/x/api/'), 'api');
  assert.equal(folderName('/'), '/');
});

test('explains a missing CLI', () => {
  assert.equal(startErrorText(new Error('agent_not_found')), texts.agentNotFound);
  assert.match(startErrorText('boom'), /boom/);
});
