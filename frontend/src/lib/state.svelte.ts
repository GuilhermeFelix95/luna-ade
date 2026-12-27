import { Events } from '@wailsio/runtime';
import type { File, PrepRun } from '../../bindings/luna/internal/services';
import { Projects, Sessions, Settings, Window } from '../../bindings/luna/internal/app';
import type { Preferences } from '../../bindings/luna/internal/app';
import type { Item, PlanEntry, Project, Session } from '../../bindings/luna/internal/core';
import type { Attached } from '../../bindings/luna/internal/core';
import { giveBack } from './attachments.ts';
import { editKey, type Draft } from './edits.ts';
import { errorText, panelWidth, withStatus } from './view.ts';

export type FloatingPlan = {
  kind: 'plan' | 'question';
  ready: boolean;
  plan: string;
  stage: number;
  minimized: boolean;
};

export const app = $state({
  projects: [] as Project[],
  sessions: [] as Session[],
  selected: '',
  // Project a new session is being written for.
  newIn: '',
  picking: false, // the window that chooses where a new session goes
  adding: false, // it was opened to add a pane
  panes: [] as string[], // the sessions side by side; empty with a single one
  showArchived: false,
  exitCodes: {} as Record<string, number>,
  shellCodes: {} as Record<string, number>,
  preferences: null as Preferences | null,
  settingsOpen: false,
  settingsSection: '', // optional target section when opening Settings
  onboardingOpen: false,
  // Connection state by CLI; empty while the CLIs are being asked.
  connections: {} as Record<string, string>,
  panelCollapsed: true,
  projectsCollapsed: true,
  panelWidth: 452,
  openChanges: '', // the session whose changes card the user opened
  dismissedChanges: {} as Record<string, boolean>, // sessions where the user minimized changes
  hidePlan: false,
  autoShowSteps: true, // always show floating steps card on startup unless disabled in Settings
  autoShowChanges: true, // automatically show floating changes card when files changed
  changes: {} as Record<string, File[]>, // changed files of each session
  plans: {} as Record<string, PlanEntry[]>, // the agent's steps of each session
  floatingPlans: {} as Record<string, FloatingPlan>, // floating PlanCard state per session
  usageOpen: false,
  openAs: 'chat', // how new sessions open: 'chat' or 'term'
  kinds: {} as Record<string, string | undefined>, // of new sessions that keep theirs
  notices: true, // the system's notifications
  notifySound: true, // cute chime when notifying
  planAutoImplement: true, // execute after finishing a Planejamento plan
  updates: 0, // counts changes of what the agents offer
  panelTab: 'diff', // 'diff', 'term', 'files' or a plugin's panel
  choices: { agent: '', allowAll: true }, // of the last new session
  openFiles: {} as Record<string, string>, // the file shown in each session
  edits: {} as Record<string, Draft>, // files edited and not saved
  commitMessages: {} as Record<string, string>,
  firstMessages: {} as Record<string, Item | undefined>,
  drafts: {} as Record<string, string>,
  attached: {} as Record<string, Attached[]>, // files of the drafts
  queues: {} as Record<string, string[]>, // messages waiting for their turn
  preps: {} as Record<string, PrepRun>, // copies being prepared
  prepChanges: 0, // counts changes of the projects' preparations
  error: '',
});

export async function reload() {
  app.projects = (await Projects.List()) ?? [];
  app.sessions = (await Sessions.List()) ?? [];
}

// Runs a user action, showing its failure instead of losing it.
export async function attempt(action: () => Promise<unknown>) {
  app.error = '';
  try {
    await action();
  } catch (error) {
    app.error = errorText(error);
  }
}

// Background tasks must not clear an error banner currently shown to the user.
export async function attemptBackground(action: () => Promise<unknown>) {
  try {
    await action();
  } catch {
    // Background refresh failures are ignored so they do not disrupt the UI.
  }
}

export async function loadPreferences() {
  app.preferences = await Settings.Get();
}

export async function loadConnections() {
  app.connections = { ...(await Settings.Connections()) };
}

export async function loadLayout() {
  app.openAs = await Window.OpenAs();
  app.notices = await Window.Notices();
  app.notifySound = await Window.NotifySound();
  app.planAutoImplement = await Window.PlanAutoImplement();
  const { tab, ...choices } = await Window.Choices();
  app.choices = choices;
  app.panelTab = tab || app.panelTab;
  const layout = await Window.Layout();
  app.projectsCollapsed = layout.left;
  app.panelCollapsed = layout.right;
  app.panelWidth = panelWidth(layout.width || app.panelWidth, window.innerWidth);
  try {
    app.autoShowSteps = localStorage.getItem('luna:autoShowSteps') !== 'false';
    app.autoShowChanges = localStorage.getItem('luna:autoShowChanges') !== 'false';
  } catch {
    app.autoShowSteps = true;
    app.autoShowChanges = true;
  }
  app.hidePlan = !app.autoShowSteps;
  await Window.SetAutoSteps(app.autoShowSteps);
}

function saveChoices() {
  void attempt(() => Window.SetChoices({ ...app.choices, tab: app.panelTab }));
}

export function choose(choices: Partial<typeof app.choices>) {
  Object.assign(app.choices, choices);
  saveChoices();
}

export function showPanel(tab: string) {
  app.panelTab = tab;
  saveChoices();
  if (app.panelCollapsed) {
    app.panelCollapsed = false;
    saveLayout();
  }
}

// Shows a file of the session in the right panel; empty goes back to the tree.
export function openFile(sessionId: string, path: string) {
  app.openFiles[sessionId] = path;
  if (path) showPanel('files');
}

// Gives a session the files open before it existed, under its project's id.
export function moveFiles(from: string, to: string) {
  app.openFiles[to] = app.openFiles[from] ?? '';
  delete app.openFiles[from];
  for (const [key, draft] of Object.entries(app.edits)) {
    const [id, path] = key.split('\n');
    if (id !== from) continue;
    app.edits[editKey(to, path)] = draft;
    delete app.edits[key];
  }
}

export function setOpenAs(value: string) {
  app.openAs = value;
  void attempt(() => Window.SetOpenAs(value));
}

export function setNotices(on: boolean) {
  app.notices = on;
  void attempt(() => Window.SetNotices(on));
}

export function setNotifySound(on: boolean) {
  app.notifySound = on;
  void attempt(() => Window.SetNotifySound(on));
}

export function setAutoShowSteps(on: boolean) {
  app.autoShowSteps = on;
  app.hidePlan = !on;
  void attempt(() => Window.SetAutoSteps(on));
  try {
    localStorage.setItem('luna:autoShowSteps', String(on));
  } catch {
    // ignore storage errors
  }
}

export function setAutoShowChanges(on: boolean) {
  app.autoShowChanges = on;
  if (on) app.dismissedChanges = {};
  try {
    localStorage.setItem('luna:autoShowChanges', String(on));
  } catch {
    // ignore storage errors
  }
}

export function setPlanAutoImplement(on: boolean) {
  app.planAutoImplement = on;
  void attempt(() => Window.SetPlanAutoImplement(on));
}

export function saveLayout() {
  void attempt(() =>
    Window.SetLayout({
      left: app.projectsCollapsed,
      right: app.panelCollapsed,
      width: app.panelWidth,
      hidePlan: app.hidePlan,
    }),
  );
}

export function listen() {
  const offShell = Events.On('shell.exit', ({ data }) => {
    app.shellCodes[data.sessionId] = data.exitCode;
  });
  const offStatus = Events.On('session.status', ({ data }) => {
    // A thread Luna opened by itself is not listed yet.
    if (!app.sessions.some((s) => s.id === data.sessionId)) void attempt(reload);
    app.sessions = withStatus(app.sessions, data.sessionId, data.status);
    if (data.status === 'exited') app.exitCodes[data.sessionId] = data.exitCode;
  });
  const offPrep = Events.On('session.prep', ({ data }) => {
    app.preps[data.sessionId] = data;
  });
  const offQueue = Events.On('session.queue', ({ data }) => {
    app.queues[data.sessionId] = data.texts ?? [];
  });
  // Messages that were not sent go back to the box, after what is there.
  const offReturned = Events.On('session.returned', ({ data }) => {
    const id = data.sessionId;
    delete app.firstMessages[id];
    const back = giveBack(app.drafts[id] ?? '', app.attached[id] ?? [], data.messages ?? []);
    app.drafts[id] = back.text;
    app.attached[id] = back.files;
  });
  const offCatalog = Events.On('agent.catalog', () => {
    app.updates++; // the lists on screen are read again
  });
  return () => {
    offCatalog();
    offShell();
    offStatus();
    offQueue();
    offPrep();
    offReturned();
  };
}
