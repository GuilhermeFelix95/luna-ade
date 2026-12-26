import { Sessions } from '../../bindings/luna/internal/app';
import { app, reload, attempt } from './state.svelte.ts';
import { currentKey, show, prune, startNew } from './grid.svelte.ts';

const preference = 'luna.returnToMain';
export const mergeUI = $state({
  returnToMain: true,
  blocked: {} as Record<string, boolean>,
  closing: '',
  history: '',
});

try {
  mergeUI.returnToMain = localStorage.getItem(preference) !== 'false';
} catch {
  /* Storage unavailable: keep the default. */
}
export function toggleReturn() {
  void attempt(async () => {
    localStorage.setItem(preference, String(!mergeUI.returnToMain));
    mergeUI.returnToMain = !mergeUI.returnToMain;
  });
}

let timer: ReturnType<typeof setTimeout>;
export async function finishMerged(id: string) {
  const session = app.sessions.find((s) => s.id === id);
  if (!session || session.archivedAt) return;
  const result = await Sessions.FinishMerged(id);
  mergeUI.blocked[id] = result === 'blocked';
  if (result !== 'main' && result !== 'home') return;
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  mergeUI.closing = id;
  try {
    if (motion) await new Promise((resolve) => setTimeout(resolve, 180));
    await reload();
    if (currentKey() === id) {
      const target =
        result === 'main' &&
        mergeUI.returnToMain &&
        app.sessions
          .filter(
            (s) =>
              s.projectId === session.projectId &&
              !s.archivedAt &&
              !s.branch &&
              s.worktree === app.projects.find((p) => p.id === session.projectId)?.path,
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (target) show(target.id);
      else {
        startNew(session.projectId);
        app.selected = '';
      }
      if (motion && !app.panes.length)
        document
          .querySelector('[data-luna="main"]')
          ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280 });
    }
    prune();
    mergeUI.history = id;
    clearTimeout(timer);
    timer = setTimeout(() => (mergeUI.history = ''), 4000);
  } finally {
    mergeUI.closing = '';
  }
}
