// Loads the plugins the user turned on. Their code runs in this window, with
// all the access Luna's own has (specs/plugins.md).
import type { Attached } from '../../../bindings/luna/internal/core';
import { Events } from '@wailsio/runtime';
import { Plugins, Sessions } from '../../../bindings/luna/internal/app';
import type { Plugin as Found } from '../../../bindings/luna/internal/services';
import { app } from '../state.svelte.ts';
import { errorText, isTerminal } from '../view.ts';
import type { Button, Command, Luna, Panel, Plugin } from './api.ts';
import { transform, type Handler, type Listener, type PluginEvents } from './events.ts';

export const plugins = $state({
  list: [] as Found[],
  safe: false, // started with --no-plugins
  errors: {} as Record<string, string>, // by plugin, from the last load
  building: '', // the plugin whose Go program is being compiled
  commands: [] as (Command & { description: string })[],
  buttons: [] as (Button & { key: string })[],
  panels: [] as (Panel & { key: string; plugin: string })[],
  theme: '', // "plugin/theme", or Luna's own
  toast: '',
});

let cleanups: (() => void)[] = [];
let listeners: Listener[] = [];
let changing = 0; // messages going through the plugins right now
let bases: Record<string, string> = {}; // where each loaded plugin is served
let round = 0;
let queue: Promise<void> = Promise.resolve();
let hide: ReturnType<typeof setTimeout>;
let watching = false;

// The message box on screen: the session's, or the new session's.
const box = () =>
  (!app.newIn && app.sessions.some((s) => s.id === app.selected) && app.selected) ||
  app.newIn ||
  app.projects[0]?.id ||
  '';

const chatSession = (id: string) => {
  const found = app.sessions.find((s) => s.id === id);
  if (!found || isTerminal(found.agentId)) return undefined;
  return { id: found.id, title: found.title, folder: found.worktree };
};

// Sends a chat message, changed by the plugins that ask to.
export async function sendMessage(id: string, text: string, files: Attached[] = []): Promise<void> {
  const session = chatSession(id);
  if (session && listeners.length) {
    changing++;
    try {
      text = await transform(listeners, { text, session }, (name, error) => {
        app.error = `${name}: ${errorText(error)}`;
      });
    } finally {
      changing--;
    }
  }
  await Sessions.Prompt(id, text, files);
}

function tell<E extends 'reply' | 'approval'>(event: E, data: PluginEvents[E]) {
  for (const l of listeners) {
    if (l.event !== event) continue;
    void guard(l.plugin, () => (l.handler as Handler<E>)(data))();
  }
}

// Watches the sessions for what the plugins listen to.
function watch() {
  const status: Record<string, string> = {};
  const reply: Record<string, string> = {}; // last message of the turn
  Events.On('session.item', ({ data: { sessionId, item } }) => {
    if (item.type === 'user') reply[sessionId] = '';
    if (item.type === 'message') reply[sessionId] = item.text ?? '';
    const session = item.type === 'approval' && item.rev === 1 && chatSession(sessionId);
    if (session) tell('approval', { title: item.title ?? '', detail: item.text ?? '', session });
  });
  Events.On('session.status', ({ data }) => {
    const before = status[data.sessionId];
    status[data.sessionId] = data.status;
    const session = chatSession(data.sessionId);
    const ended = before === 'running' || before === 'waiting_approval';
    if (session && ended && data.status === 'idle') {
      tell('reply', { text: reply[data.sessionId] ?? '', session });
    }
  });
}

// A plugin's failure is shown, and never takes Luna down.
function guard(name: string, run: () => unknown) {
  return async () => {
    try {
      await run();
    } catch (error) {
      app.error = `${name}: ${errorText(error)}`;
    }
  };
}

function api(plugin: Found, mine: number): Luna {
  const current = () => mine === round; // a reload leaves the old one behind
  const session = () => (app.newIn ? undefined : app.sessions.find((s) => s.id === app.selected));
  return {
    version: 1,
    command({ name, description, run }) {
      if (!current()) return;
      if (!/^[\w-]+$/.test(name)) throw new Error(`nome de comando inválido: ${name}`);
      plugins.commands.push({
        name,
        description: `${description} (plugin ${plugin.name})`,
        run: guard(plugin.name, run),
      });
    },
    button({ title, run }) {
      if (!current()) return;
      plugins.buttons.push({
        key: `${plugin.id} ${plugins.buttons.length}`,
        title: String(title),
        run: guard(plugin.name, run),
      });
    },
    panel({ title, render }) {
      if (!current()) return;
      if (typeof render !== 'function') throw new Error('o painel precisa de render');
      plugins.panels.push({
        key: `${plugin.id} ${plugins.panels.length}`,
        plugin: plugin.name,
        title: String(title),
        render,
      });
    },
    on(event, handler) {
      if (!current()) return;
      if (!['send', 'reply', 'approval'].includes(event) || typeof handler !== 'function') {
        throw new Error(`evento desconhecido: ${event}`);
      }
      listeners.push({ plugin: plugin.name, event, handler: handler as Listener['handler'] });
    },
    async call(method, params) {
      const result = await Plugins.Call(plugin.id, String(method), JSON.stringify(params ?? null));
      return JSON.parse(result) as unknown;
    },
    insert(text) {
      const key = box();
      const draft = app.drafts[key];
      app.drafts[key] = draft ? `${draft.trimEnd()} ${text}` : String(text);
    },
    async send(text) {
      const open = session();
      if (!open) throw new Error('nenhuma sessão aberta');
      // A listener that sends would otherwise be asked about its own message.
      if (changing) await Sessions.Prompt(open.id, String(text), []);
      else await sendMessage(open.id, String(text));
    },
    session() {
      const open = session();
      return open ? { id: open.id, title: open.title, folder: open.worktree } : null;
    },
    toast(text) {
      plugins.toast = String(text);
      clearTimeout(hide);
      hide = setTimeout(() => (plugins.toast = ''), 3000);
    },
  };
}

async function start(plugin: Found, mine: number) {
  if (plugin.go) plugins.building = plugin.id;
  const { base, files } = await Plugins.Load(plugin.id).finally(() => (plugins.building = ''));
  const code = files ?? [];
  if (code.length) {
    // Fetched only when there is TypeScript to compile.
    const { transformSync } = await import('amaro');
    await Plugins.Publish(
      plugin.id,
      code.map((f) => transformSync(f.text, { mode: 'strip-only', filename: f.path }).code),
    );
  }
  bases[plugin.id] = base;
  if (!plugin.main) return;
  const module = (await import(/* @vite-ignore */ base + plugin.main)) as { default?: Plugin };
  if (typeof module.default !== 'function') throw new Error('falta o export default');
  const cleanup = await module.default(api(plugin, mine));
  if (typeof cleanup === 'function') cleanups.push(cleanup);
}

// The themes of the plugins that are on, each with its wallpaper's address.
export const themeList = () =>
  plugins.list
    .filter((p) => p.enabled && !p.error)
    .flatMap((p) =>
      (p.themes ?? []).map((t) => ({
        value: `${p.id}/${t.id}`,
        name: t.name,
        plugin: p.name,
        image: t.wallpaper && bases[p.id] ? fileUrl(p.id, t.wallpaper) : '',
      })),
    );

const fileUrl = (id: string, file: string) =>
  bases[id] + file.split('/').map(encodeURIComponent).join('/');

// The stylesheet of the chosen theme, if its plugin is on.
function applyTheme() {
  document.getElementById('plugin-theme')?.remove();
  const root = document.documentElement.style;
  root.removeProperty('--wallpaper');
  const [id, name] = plugins.theme.split('/');
  const theme = plugins.list.find((p) => p.id === id)?.themes?.find((t) => t.id === name);
  if (!theme || !bases[id]) return;
  const link = document.createElement('link');
  link.id = 'plugin-theme';
  link.rel = 'stylesheet';
  link.href = bases[id] + theme.file;
  document.head.append(link);
  if (theme.wallpaper) {
    root.setProperty('--wallpaper', `url("${fileUrl(id, theme.wallpaper)}")`);
  }
}

async function reloadAll() {
  const mine = ++round;
  for (const cleanup of cleanups) {
    try {
      cleanup();
    } catch (error) {
      app.error = errorText(error);
    }
  }
  cleanups = [];
  listeners = [];
  bases = {};
  plugins.commands = [];
  plugins.buttons = [];
  plugins.panels = [];
  plugins.errors = {};
  plugins.safe = await Plugins.Safe();
  plugins.list = (await Plugins.List()) ?? [];
  plugins.theme = await Plugins.Theme();
  for (const plugin of plugins.list) {
    if (!plugin.enabled || plugin.error || plugins.safe) continue;
    try {
      await start(plugin, mine);
    } catch (error) {
      plugins.errors[plugin.id] = error instanceof Error ? error.message : String(error);
    }
  }
  applyTheme();
}

// One load at a time: two would register everything twice.
export function loadPlugins(): Promise<void> {
  if (!watching) {
    watching = true;
    watch();
  }
  queue = queue.then(reloadAll).catch((error) => {
    app.error = errorText(error);
  });
  return queue;
}

export async function setTheme(theme: string) {
  await Plugins.SetTheme(theme);
  plugins.theme = theme;
  applyTheme();
}
