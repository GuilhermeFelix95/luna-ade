import assert from 'node:assert/strict';
import { test } from 'node:test';
import { revealStep } from './reveal.ts';

const drain = (text: string, frame = 32) => {
  let shown = 0;
  let now = 0;
  while (shown < text.length) {
    now += frame;
    shown = revealStep(text, shown, frame, 500 - now);
  }
  return now;
};

test('a burst is fully shown within half a second', () => {
  assert.ok(drain('a'.repeat(20_000)) <= 512);
});

test('a short text is typed, not dropped at once', () => {
  assert.ok(revealStep('a'.repeat(100), 0, 32, 500) < 100);
  assert.ok(drain('a'.repeat(100)) <= 512);
});

test('never splits a character in two', () => {
  const text = `${'a'.repeat(6)}😀b`;
  assert.equal(revealStep(text, 0, 32, 500), 8);
});
