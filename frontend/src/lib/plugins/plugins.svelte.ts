// Loads the plugins the user turned on. Their code runs in this window, with
// all the access Luna's own has (specs/plugins.md).
import type { Attached } from '../../../bindings/luna/internal/core';
import { Events } from '@wailsio/runtime';
import { Plugins, Sessions } from '../../../bindings/luna/internal/app';
import type { Plugin as Found, PluginDriverInfo } from '../../../bindings/luna/internal/services';
import { app } from '../state.svelte.ts';
import { errorText, isTerminal } from '../view.ts';
import type {
  Button,
  Command,
  Luna,
  ModalOptions,
  Panel,
  Plugin,
  SidebarItem,
  View,
} from './api.ts';
import {
  isBrandHidden,
  isValidPluginKey,
  transform,
  type Handler,
  type Listener,
  type PluginEvents,
} from './events.ts';

export type RegisteredView = View & { key: string; pluginId: string; plugin: string };
export type RegisteredSidebarItem = SidebarItem & { key: string; pluginId: string; plugin: string };
export type ActiveModal = ModalOptions & { key: string; plugin: string };

export const plugins = $state({
  list: [] as Found[],
  safe: false, // started with --no-plugins
  errors: {} as Record<string, string>, // by plugin, from the last load
  building: '', // the plugin whose Go program is being compiled
  commands: [] as (Command & { description: string })[],
  buttons: [] as (Button & { key: string })[],
  panels: [] as (Panel & { key: string; plugin: string })[],
  views: [] as RegisteredView[],
  sidebar: [] as RegisteredSidebarItem[],
  drivers: [] as PluginDriverInfo[],
  activeView: '', // key of the active plugin view in main, or ''
  modal: null as ActiveModal | null,
  theme: '', // "plugin/theme", or Luna's own
  toast: '',
});

let cleanups: (() => void)[] = [];
let listeners: Listener[] = [];
let pushListeners: {
  pluginId: string;
  plugin: string;
  event: string;
  handler: (data: unknown) => unknown;
}[] = [];
let changing = 0; // messages going through the plugins right now
let bases: Record<string, string> = {}; // where each loaded plugin is served
let round = 0;
let modalSeq = 0;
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
  Events.On('plugin.event', ({ data }) => {
    const payload = data as { pluginId?: string; event?: string; data?: unknown };
    if (!payload?.pluginId || !payload?.event) return;
    for (const l of pushListeners) {
      if (l.pluginId === payload.pluginId && l.event === payload.event) {
        void guard(l.plugin, () => l.handler(payload.data))();
      }
    }
  });
}

// Restores Luna's logo and brand name (and hidden ancestors) if a plugin theme or script hides them.
export function protectBrand() {
  for (const el of document.querySelectorAll<HTMLElement>(
    '[data-luna="logo"], [data-luna="brand-name"]',
  )) {
    const computed = getComputedStyle(el);
    if (isBrandHidden(computed)) {
      el.style.setProperty('display', el.tagName === 'IMG' ? 'block' : 'inline-block', 'important');
      el.style.setProperty('visibility', 'visible', 'important');
      el.style.setProperty('opacity', '1', 'important');
    }
    if (el.dataset.luna === 'brand-name' && el.textContent?.trim() !== 'Luna') {
      el.textContent = 'Luna';
    }
    let parent = el.parentElement;
    while (parent && parent !== document.body) {
      if (isBrandHidden(getComputedStyle(parent))) {
        parent.style.setProperty('display', 'flex', 'important');
        parent.style.setProperty('visibility', 'visible', 'important');
        parent.style.setProperty('opacity', '1', 'important');
      }
      parent = parent.parentElement;
    }
  }
}

export const pluginDriverName = (id: string) =>
  plugins.drivers.find((d) => d.id === id)?.name ?? '';

export function openPluginView(key: string) {
  if (plugins.views.some((v) => v.key === key)) {
    plugins.activeView = key;
  }
}

export function closePluginView() {
  plugins.activeView = '';
}

export function closePluginModal(key?: string) {
  if (!key || plugins.modal?.key === key) {
    plugins.modal = null;
  }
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
    view({ id, title, render }) {
      if (!current()) return;
      if (!isValidPluginKey(id)) throw new Error(`id de view inválido: ${id}`);
      if (typeof render !== 'function') throw new Error('a view precisa de render');
      const key = `${plugin.id}:${id}`;
      plugins.views = plugins.views.filter((v) => v.key !== key);
      plugins.views.push({
        key,
        id,
        pluginId: plugin.id,
        plugin: plugin.name,
        title: String(title),
        render,
      });
    },
    sidebar({ id, title, view, run }) {
      if (!current()) return;
      if (!isValidPluginKey(id)) throw new Error(`id de sidebar inválido: ${id}`);
      if (!view && typeof run !== 'function')
        throw new Error('o item da sidebar precisa de view ou run');
      const key = `${plugin.id}:${id}`;
      plugins.sidebar = plugins.sidebar.filter((item) => item.key !== key);
      plugins.sidebar.push({
        key,
        id,
        pluginId: plugin.id,
        plugin: plugin.name,
        title: String(title),
        view,
        run: typeof run === 'function' ? guard(plugin.name, run) : undefined,
      });
    },
    openView(id) {
      openPluginView(`${plugin.id}:${id}`);
    },
    closeView() {
      closePluginView();
    },
    modal({ title, render }) {
      if (!current()) return () => {};
      if (typeof render !== 'function') throw new Error('o modal precisa de render');
      const key = `${plugin.id}:${++modalSeq}`;
      const close = () => closePluginModal(key);
      plugins.modal = {
        key,
        plugin: plugin.name,
        title: String(title),
        render: (el) => render(el, close),
      };
      return close;
    },
    on(event, handler) {
      if (!current()) return;
      if (!['send', 'reply', 'approval'].includes(event) || typeof handler !== 'function') {
        throw new Error(`evento desconhecido: ${event}`);
      }
      listeners.push({ plugin: plugin.name, event, handler: handler as Listener['handler'] });
    },
    onEvent(event, handler) {
      if (!current()) return () => {};
      if (typeof event !== 'string' || !event || typeof handler !== 'function') {
        throw new Error(`evento inválido: ${String(event)}`);
      }
      const entry = { pluginId: plugin.id, plugin: plugin.name, event, handler };
      pushListeners.push(entry);
      return () => {
        pushListeners = pushListeners.filter((item) => item !== entry);
      };
    },
    async call(method, params) {
      const result = await Plugins.Call(plugin.id, String(method), JSON.stringify(params ?? null));
      return JSON.parse(result) as unknown;
    },
    storage: {
      async get<T = unknown>(key: string): Promise<T | null> {
        if (!isValidPluginKey(key)) throw new Error(`chave inválida: ${key}`);
        const raw = await Plugins.GetData(plugin.id, key);
        if (!raw) return null;
        return JSON.parse(raw) as T;
      },
      async set(key: string, value: unknown): Promise<void> {
        if (!isValidPluginKey(key)) throw new Error(`chave inválida: ${key}`);
        await Plugins.SetData(plugin.id, key, JSON.stringify(value ?? null));
      },
    },
    actions: {
      async rename(sessionId: string, title: string) {
        await Sessions.Rename(String(sessionId), String(title));
      },
      async cancel(sessionId: string) {
        await Sessions.Cancel(String(sessionId));
      },
      async respond(sessionId: string, requestId: string, optionId: string) {
        await Sessions.Respond(String(sessionId), String(requestId), String(optionId));
      },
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
    sessions() {
      return app.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        folder: s.worktree,
        status: s.status,
      }));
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
  if (!theme || !bases[id]) {
    requestAnimationFrame(protectBrand);
    return;
  }
  const link = document.createElement('link');
  link.id = 'plugin-theme';
  link.rel = 'stylesheet';
  link.href = bases[id] + theme.file;
  link.addEventListener('load', () => requestAnimationFrame(protectBrand), { once: true });
  document.head.append(link);
  if (theme.wallpaper) {
    root.setProperty('--wallpaper', `url("${fileUrl(id, theme.wallpaper)}")`);
  }
  requestAnimationFrame(protectBrand);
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
  pushListeners = [];
  bases = {};
  plugins.commands = [];
  plugins.buttons = [];
  plugins.panels = [];
  plugins.views = [];
  plugins.sidebar = [];
  plugins.modal = null;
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
  if (!plugins.views.some((v) => v.key === plugins.activeView)) {
    plugins.activeView = '';
  }
  plugins.drivers = plugins.safe ? [] : ((await Plugins.DriverList()) ?? []);
  applyTheme();
  requestAnimationFrame(protectBrand);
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
