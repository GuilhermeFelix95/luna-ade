import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLocale } from './i18n.ts';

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
