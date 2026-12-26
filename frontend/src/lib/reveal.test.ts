import assert from 'node:assert/strict';
import { test } from 'node:test';
import { revealAdvance } from './reveal.ts';

const drain = (text: string, frame = 16) => {
  let shown = 0;
  let carry = 0;
  let elapsed = 0;
  while (shown < text.length) {
    elapsed += frame;
    const res = revealAdvance(text, shown, carry, frame);
    shown = res.shown;
    carry = res.carry;
  }
  return elapsed;
};

test('short text glides fast and smoothly (~120 chars/s)', () => {
  const elapsed = drain('a'.repeat(100));
  assert.ok(elapsed >= 600, `expected smooth reveal >= 600ms, got ${elapsed}ms`);
  assert.ok(elapsed <= 1100, `expected fast reveal <= 1100ms, got ${elapsed}ms`);
});

test('fractional carry advances smoothly on small frames', () => {
  const first = revealAdvance('hello world', 0, 0, 4);
  assert.equal(first.shown, 0);
  assert.ok(first.carry > 0);
  const second = revealAdvance('hello world', first.shown, first.carry, 12);
  assert.ok(second.shown >= 1);
});

test('large bursts accelerate gently and finish without stalling', () => {
  const elapsed = drain('a'.repeat(20_000));
  assert.ok(elapsed <= 12_000, `expected burst to catch up, got ${elapsed}ms`);
});

test('never splits a surrogate pair', () => {
  const text = `${'a'.repeat(6)}😀b`;
  const res = revealAdvance(text, 6, 0, 10);
  assert.equal(res.shown, 8);
});
