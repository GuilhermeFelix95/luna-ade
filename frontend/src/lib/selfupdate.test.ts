import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failure, markVersionSeen, megabytes, shouldShowWhatsNew } from './selfupdate.ts';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

test('an update failure shows only the message', () => {
  const wrapped = new Error('{"message":"download cancelado","kind":"RuntimeError"}');
  assert.equal(failure(wrapped), 'Download cancelado');
  assert.equal(failure('o download falhou'), 'O download falhou');
  assert.equal(megabytes(7_040_000), '7,0');
});

test('shouldShowWhatsNew only triggers after an upgrade and waits for markVersionSeen', () => {
  const storage = fakeStorage();

  // Dev build never triggers.
  assert.equal(shouldShowWhatsNew('', storage), false);

  // First run records version and does not open the modal.
  assert.equal(shouldShowWhatsNew('0.13.0', storage), false);
  assert.equal(storage.getItem('luna.lastSeenVersion'), '0.13.0');

  // Same version does not open.
  assert.equal(shouldShowWhatsNew('0.13.0', storage), false);

  // Upgraded version triggers, and keeps triggering until marked seen (e.g. if offline).
  assert.equal(shouldShowWhatsNew('0.14.0', storage), true);
  assert.equal(shouldShowWhatsNew('0.14.0', storage), true);

  // Once marked seen, does not open again.
  markVersionSeen('0.14.0', storage);
  assert.equal(shouldShowWhatsNew('0.14.0', storage), false);
});
