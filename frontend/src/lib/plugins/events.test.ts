import assert from 'node:assert/strict';
import test from 'node:test';

import { transform, type Listener } from './events.ts';

test('a message goes through the plugins in order; a failing or slow one is skipped', async () => {
  const on = (plugin: string, handler: (e: { text: string }) => unknown): Listener => ({
    plugin,
    event: 'send',
    handler: handler as Listener['handler'],
  });
  const failed: string[] = [];
  const text = await transform(
    [
      on('a', (e) => `${e.text} a`),
      on('quebrado', () => {
        throw new Error('x');
      }),
      on('lento', () => new Promise(() => {})),
      on('calado', () => undefined),
      on('b', async (e) => `${e.text} b`),
    ],
    { text: 'oi', session: { id: '1', title: 't', folder: 'f' } },
    (plugin) => failed.push(plugin),
    20,
  );
  assert.equal(text, 'oi a b');
  assert.deepEqual(failed, ['quebrado', 'lento']);
});
