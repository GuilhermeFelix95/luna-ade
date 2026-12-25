// The grid of sessions: which panes are on screen and which one is in focus.
// The focused pane is what app.selected or app.newIn says, as with one session.
import { Window } from '../../bindings/luna/internal/app';
import { added, alive, freeKey, projectOf, shown } from './grid.ts';
import { noProject } from './projects.ts';
import { app, attempt, saveLayout, setOpenAs } from './state.svelte.ts';

// The key of what is on screen.
export function currentKey() {
  if (app.newIn) return app.newIn;
  const session = app.sessions.find((s) => s.id === app.selected);
  return session?.id ?? app.projects[0]?.id ?? '';
}

function focus(key: string) {
  const session = app.sessions.some((s) => s.id === key);
  app.newIn = session ? '' : key;
  if (session) app.selected = key;
}

function save() {
  const panes = $state.snapshot(app.panes);
  void attempt(() => Window.SetPanes({ keys: panes, focus: panes.indexOf(currentKey()) }));
}

// Puts a session, or a new one, in the focused pane; one already in the grid
// only gets the focus.
export function show(key: string) {
  const grid = app.panes.length > 0;
  if (grid) app.panes = shown(app.panes, currentKey(), key);
  focus(key);
  if (grid) save();
}

// Chat or terminal for the sessions created from now on; the new ones already on
// screen stay as they are.
export function openNextAs(kind: string) {
  for (const key of [...app.panes, currentKey()]) app.kinds[key] ??= app.openAs;
  setOpenAs(kind);
}

// A new session of the project, in the focused pane or in one more.
export function startNew(projectId: string, beside = false) {
  if (!beside && app.newIn && projectOf(app.newIn) === projectId) {
    delete app.kinds[app.newIn];
    return;
  }
  const panes = app.panes.length || !beside ? app.panes : [currentKey()];
  const key = freeKey($state.snapshot(panes), projectId);
  delete app.kinds[key];
  if (beside) addPane(key);
  else show(key);
}

export function focusPane(key: string) {
  if (key !== currentKey()) show(key);
}

// Opens the grid, or one more pane of it.
export function addPane(key: string) {
  if (!app.panes.length) {
    app.panelCollapsed = true; // the panes need the width
    saveLayout();
  }
  const panes = added($state.snapshot(app.panes), currentKey(), key);
  app.panes = panes.length > 1 ? panes : [];
  if (panes.includes(key)) focus(key);
  save();
}

// With one pane left the screen is the single one again.
function keep(panes: string[]) {
  const current = currentKey();
  const at = app.panes.indexOf(current);
  app.panes = panes.length > 1 ? panes : [];
  if (panes.length && !panes.includes(current)) {
    focus(panes[Math.min(Math.max(at, 0), panes.length - 1)]);
  }
  save();
}

export const closePane = (key: string) => keep(app.panes.filter((pane) => pane !== key));

// The new session written in a pane now exists.
export function started(key: string, id: string) {
  const focused = currentKey() === key;
  if (app.panes.includes(key)) app.panes = shown(app.panes, key, id);
  if (focused) focus(id);
  if (app.panes.length) save();
}

const projectIds = () => [...app.projects.map((p) => p.id), noProject];

// After something was removed or archived.
export function prune() {
  if (app.panes.length) keep(alive(app.panes, app.sessions, projectIds()));
}

export async function restorePanes() {
  const saved = await Window.Panes();
  const panes = alive(saved.keys ?? [], app.sessions, projectIds());
  if (panes.length < 2) return;
  app.panes = panes;
  focus(panes[saved.focus] ?? panes[0]);
}
