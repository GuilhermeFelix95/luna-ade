import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visualAddress } from './visualAddress.ts';
test('Visuals aceita HTML relativo e servidores locais', () => {
  assert.deepEqual(visualAddress('site/index.html'), { file: 'site/index.html' });
  assert.deepEqual(visualAddress('localhost:5173/a'), { url: 'http://localhost:5173/a' });
  assert.deepEqual(visualAddress('https://127.0.0.1/'), { url: 'https://127.0.0.1/' });
  for (const input of [
    '../a.html',
    '/a.htm',
    'ftp://localhost.example.com',
    'localhost:99999',
    'http://localhost@evil.com',
    'data:text/html,a.html',
    '//example.com/a.html',
  ])
    assert.equal(visualAddress(input), null);
});

test('Visuals aceita sites HTTP(S) explícitos sem credenciais', () => {
  for (const url of ['https://example.org/docs?q=1', 'http://example.org:8080/'])
    assert.deepEqual(visualAddress(url), { url });
  for (const url of [
    'example.org',
    'javascript:alert(1)',
    'https://user:pass@example.org',
    'file:///etc/passwd',
  ])
    assert.equal(visualAddress(url), null);
});
