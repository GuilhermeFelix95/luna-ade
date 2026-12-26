import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVisual, preview, prose, marker } from './visuals.ts';
const screen = { name: 'Mobile', width: 390, height: 800, html: '<button>Reservar</button>' };
const message = (screens: unknown[]) =>
  'Antes' + marker + '\n' + JSON.stringify({ title: 'Serra', screens }) + '\n```Depois';
test('preserva telas e texto sem expor JSON durante streaming', () => {
  const text = message([screen, screen]);
  assert.deepEqual(parseVisual(text, 4), { title: 'Serra', seq: 4, screens: [screen, screen] });
  assert.equal(prose(text), 'AntesDepois');
  assert.equal(prose(text.slice(0, -10)), 'Antes');
});
test('rejeita versões incompletas ou fora dos limites', () => {
  for (const text of [
    marker,
    message([]),
    message([screen, null]),
    message([{ ...screen, width: 99999 }]),
    message(Array(7).fill(screen)),
  ])
    assert.equal(parseVisual(text, 1), null);
});
test('preview preserva HTML interativo com CSP sem rede externa', () => {
  const html = '<style>.a{color:red}</style><input id="q"><script>window.x=1</script>';
  const doc = preview(html);
  assert.match(doc, /script-src 'unsafe-inline'/);
  assert.match(doc, /connect-src 'none'/);
  assert.ok(doc.includes(html));
});
