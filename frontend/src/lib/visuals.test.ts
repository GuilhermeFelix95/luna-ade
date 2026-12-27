import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVisual, preview, prose, marker, zoomByKey, zoomByWheel } from './visuals.ts';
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
test('preview preserva HTML interativo com CSP sem rede externa e ponte de zoom', () => {
  const html = '<style>.a{color:red}</style><input id="q"><script>window.x=1</script>';
  const doc = preview(html);
  assert.match(doc, /script-src 'unsafe-inline'/);
  assert.match(doc, /connect-src 'none'/);
  assert.match(doc, /luna-visual-zoom/);
  assert.ok(doc.includes(html));
});
test('zoomByWheel amplia, reduz e respeita limites 20%-500%', () => {
  assert.ok(zoomByWheel(1, -120) > 1);
  assert.ok(zoomByWheel(1, 120) < 1);
  assert.equal(zoomByWheel(1, 0), 1);
  assert.equal(zoomByWheel(5, -5000), 5);
  assert.equal(zoomByWheel(0.2, 5000), 0.2);
});
test('zoomByKey trata +, -, = e 0 respeitando limites', () => {
  assert.equal(zoomByKey(1, '+'), 1.1);
  assert.equal(zoomByKey(1, '='), 1.1);
  assert.equal(zoomByKey(1, '-'), 0.9);
  assert.equal(zoomByKey(2.5, '0'), 1);
  assert.equal(zoomByKey(1, 'a'), null);
});
