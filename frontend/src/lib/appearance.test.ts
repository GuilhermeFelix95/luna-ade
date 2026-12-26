import assert from 'node:assert/strict';
import test from 'node:test';
import { applyThemeMode, loadThemeMode } from './appearance.ts';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k),
  };
}

test('loadThemeMode defaults to auto and accepts light/dark/auto', () => {
  assert.equal(loadThemeMode(fakeStorage()), 'auto');
  assert.equal(loadThemeMode(fakeStorage({ 'luna.themeMode': 'light' })), 'light');
  assert.equal(loadThemeMode(fakeStorage({ 'luna.themeMode': 'dark' })), 'dark');
  assert.equal(loadThemeMode(fakeStorage({ 'luna.themeMode': 'invalid' })), 'auto');
});

test('applyThemeMode sets or removes data-theme and persists choice', () => {
  const storage = fakeStorage();
  const root = fakeRoot();

  applyThemeMode('light', root, storage);
  assert.equal(root.attrs.get('data-theme'), 'light');
  assert.equal(storage.getItem('luna.themeMode'), 'light');

  applyThemeMode('dark', root, storage);
  assert.equal(root.attrs.get('data-theme'), 'dark');
  assert.equal(storage.getItem('luna.themeMode'), 'dark');

  applyThemeMode('auto', root, storage);
  assert.equal(root.attrs.has('data-theme'), false);
  assert.equal(storage.getItem('luna.themeMode'), 'auto');
});
