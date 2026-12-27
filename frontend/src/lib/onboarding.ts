import type { Preferences } from '../../bindings/luna/internal/app';
import type { Update } from '../../bindings/luna/internal/services';

export const ONBOARDING_KEY = 'luna:onboardingDone';

export type OnboardingCliId = 'claude' | 'codex' | 'agy' | 'opencode';

export type OnboardingCli = {
  id: OnboardingCliId;
  code: string;
  name: string;
  bin: string;
  version: string;
  latest: string;
  adapter: string;
  status: 'ready' | 'update' | 'missing';
  updateProgram: string;
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function shouldShowOnboarding(storage: StorageLike | undefined = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(ONBOARDING_KEY) !== 'true';
  } catch {
    return false;
  }
}

export function markOnboardingDone(storage: StorageLike | undefined = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(ONBOARDING_KEY, 'true');
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
}

function versionText(version: string): string {
  return version.replace(/^v/, '').trim();
}

function adapterText(name: string, version: string, fallback: string): string {
  const clean = versionText(version);
  return clean ? `${name} ${clean}` : fallback;
}

export function buildOnboardingClis(
  preferences: Preferences | null,
  updates: readonly Update[] = [],
): OnboardingCli[] {
  const updateFor = (program: string) => updates.find((u) => u.program === program);

  const defs: Array<{
    id: OnboardingCliId;
    code: string;
    name: string;
    bin: string;
    version: string;
    adapter: string;
    updateKey: string;
  }> = [
    {
      id: 'claude',
      code: 'CC',
      name: 'Claude Code',
      bin: preferences?.claude.path ?? '',
      version: versionText(preferences?.claude.version ?? ''),
      adapter: preferences?.adapter.path
        ? adapterText('claude-agent-acp', preferences.adapter.version, 'claude-agent-acp')
        : 'claude-agent-acp',
      updateKey: 'claude',
    },
    {
      id: 'codex',
      code: 'CX',
      name: 'Codex',
      bin: preferences?.codex.path ?? '',
      version: versionText(preferences?.codex.version ?? ''),
      adapter: preferences?.codexAdapter.path
        ? adapterText('codex-acp', preferences.codexAdapter.version, 'codex-acp')
        : 'codex-acp',
      updateKey: 'codex',
    },
    {
      id: 'agy',
      code: 'AG',
      name: 'Antigravity',
      bin: preferences?.antigravity.path ?? '',
      version: versionText(preferences?.antigravity.version ?? ''),
      adapter: 'nativo',
      updateKey: 'agy',
    },
    {
      id: 'opencode',
      code: 'OC',
      name: 'OpenCode',
      bin: preferences?.openCode.path ?? '',
      version: versionText(preferences?.openCode.version ?? ''),
      adapter: 'nativo',
      updateKey: 'opencode',
    },
  ];

  return defs.map((def) => {
    if (!def.bin) {
      return {
        id: def.id,
        code: def.code,
        name: def.name,
        bin: '',
        version: '',
        latest: '',
        adapter: '',
        status: 'missing',
        updateProgram: '',
      };
    }
    const upd = updateFor(def.updateKey);
    const latest = upd ? versionText(upd.latest) : '';
    return {
      id: def.id,
      code: def.code,
      name: def.name,
      bin: def.bin,
      version: def.version || (upd ? versionText(upd.current) : ''),
      latest,
      adapter: def.adapter,
      status: latest ? 'update' : 'ready',
      updateProgram: latest ? def.updateKey : '',
    };
  });
}

export function pickDefaultCli(clis: readonly OnboardingCli[], currentAgent: string): string {
  if (currentAgent && clis.some((c) => c.id === currentAgent && c.status !== 'missing')) {
    return currentAgent;
  }
  return clis.find((c) => c.status !== 'missing')?.id ?? '';
}

export function onboardingSummary(
  defaultName: string,
  allowAll: boolean,
  worktree: boolean,
  autoUpdate: boolean,
): string {
  const parts = [
    defaultName ? `Tudo pronto com ${defaultName}` : 'Você pode configurar uma CLI depois',
    allowAll ? 'Permitir tudo' : 'Pedir aprovação',
    worktree ? 'Worktree ativo' : 'Worktree desativado',
    autoUpdate ? 'Auto-update ativo' : 'Auto-update manual',
  ];
  return parts.join(' · ');
}
