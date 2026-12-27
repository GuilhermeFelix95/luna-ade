import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { Preferences } from '../../bindings/luna/internal/app';
import type { Update } from '../../bindings/luna/internal/services';
import {
  ONBOARDING_KEY,
  buildOnboardingClis,
  markOnboardingDone,
  onboardingSummary,
  pickDefaultCli,
  shouldShowOnboarding,
} from './onboarding.ts';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const samplePrefs: Preferences = {
  lunaReady: true,
  claude: { path: '/home/u/.local/bin/claude', version: 'v2.1.353' },
  adapter: { path: '/home/u/.local/bin/claude-agent-acp', version: '0.120.1' },
  editor: { path: '', version: '' },
  codex: { path: '/usr/bin/codex', version: '0.179.0' },
  codexAdapter: { path: '/home/u/.local/bin/codex-acp', version: '2.18.0' },
  openCode: { path: '', version: '' },
  antigravity: { path: '/usr/local/bin/agy', version: '1.14.0' },
};

test('shouldShowOnboarding checks localStorage key and markOnboardingDone persists it', () => {
  const store = memoryStorage();
  assert.equal(shouldShowOnboarding(store), true);
  markOnboardingDone(store);
  assert.equal(store.getItem(ONBOARDING_KEY), 'true');
  assert.equal(shouldShowOnboarding(store), false);
});

test('shouldShowOnboarding returns false without storage', () => {
  assert.equal(shouldShowOnboarding(undefined), false);
});

test('buildOnboardingClis maps installed, outdated and missing CLIs', () => {
  const updates: Update[] = [
    {
      program: 'codex',
      name: 'Codex',
      current: '0.179.0',
      latest: '0.182.0',
      command: 'npm install -g @openai/codex@latest',
    },
  ];
  const clis = buildOnboardingClis(samplePrefs, updates);
  assert.equal(clis.length, 4);
  assert.deepEqual(
    clis.map((c) => [c.id, c.status, c.version, c.latest]),
    [
      ['claude', 'ready', '2.1.353', ''],
      ['codex', 'update', '0.179.0', '0.182.0'],
      ['agy', 'ready', '1.14.0', ''],
      ['opencode', 'missing', '', ''],
    ],
  );
  assert.equal(clis[0].adapter, 'claude-agent-acp 0.120.1');
  assert.equal(clis[2].adapter, 'nativo');
});

test('pickDefaultCli prefers current installed CLI or falls back to first installed', () => {
  const clis = buildOnboardingClis(samplePrefs, []);
  assert.equal(pickDefaultCli(clis, 'agy'), 'agy');
  assert.equal(pickDefaultCli(clis, 'opencode'), 'claude');
  assert.equal(pickDefaultCli(buildOnboardingClis(null, []), 'claude'), '');
});

test('onboardingSummary formats all preferences', () => {
  assert.equal(
    onboardingSummary('Claude Code', false, true, true),
    'Tudo pronto com Claude Code · Pedir aprovação · Worktree ativo · Auto-update ativo',
  );
  assert.equal(
    onboardingSummary('', true, false, false),
    'Você pode configurar uma CLI depois · Permitir tudo · Worktree desativado · Auto-update manual',
  );
});
