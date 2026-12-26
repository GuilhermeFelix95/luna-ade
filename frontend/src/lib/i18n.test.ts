import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectLocale,
  loadLanguagePreference,
  resolveLocale,
  saveLanguagePreference,
} from './i18n.ts';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

test('detectLocale follows system language with pt-BR fallback', () => {
  assert.equal(detectLocale('en'), 'en');
  assert.equal(detectLocale('en-US'), 'en');
  assert.equal(detectLocale('en-GB'), 'en');
  assert.equal(detectLocale('EN-CA'), 'en');
  assert.equal(detectLocale('pt-BR'), 'pt-BR');
  assert.equal(detectLocale('pt'), 'pt-BR');
  assert.equal(detectLocale('es-ES'), 'pt-BR');
  assert.equal(detectLocale(''), 'pt-BR');
});

test('language preference loads, saves and resolves overrides', () => {
  const storage = fakeStorage();
  assert.equal(loadLanguagePreference(storage), 'auto');

  saveLanguagePreference('en', storage);
  assert.equal(loadLanguagePreference(storage), 'en');
  assert.equal(resolveLocale('en', 'pt-BR'), 'en');

  saveLanguagePreference('pt-BR', storage);
  assert.equal(loadLanguagePreference(storage), 'pt-BR');
  assert.equal(resolveLocale('pt-BR', 'en-US'), 'pt-BR');

  saveLanguagePreference('auto', storage);
  assert.equal(loadLanguagePreference(storage), 'auto');
  assert.equal(resolveLocale('auto', 'en-US'), 'en');
  assert.equal(resolveLocale('auto', 'pt-BR'), 'pt-BR');
});
