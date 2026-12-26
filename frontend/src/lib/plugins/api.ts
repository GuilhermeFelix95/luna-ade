// What a plugin gets (specs/plugins.md), version 1 + Pi Roam-inspired extensions.

import type { Handler, PluginEvents } from './events.ts';

export interface Command {
  name: string;
  description: string;
  run: () => unknown;
}

export interface Button {
  title: string;
  run: () => unknown;
}

export interface Panel {
  title: string;
  // Draws into element each time the panel comes on screen; may return what
  // undoes it, for when it leaves.
  render: (element: HTMLElement) => void | (() => void) | Promise<void | (() => void)>;
}

export interface View {
  id: string;
  title: string;
  // Draws a full view into the main area; may return a cleanup function.
  render: (element: HTMLElement) => void | (() => void) | Promise<void | (() => void)>;
}

export interface SidebarItem {
  id: string;
  title: string;
  view?: string; // opens a view registered by the same plugin
  run?: () => unknown;
}

export interface ModalOptions {
  title: string;
  render: (
    element: HTMLElement,
    close: () => void,
  ) => void | (() => void) | Promise<void | (() => void)>;
}

export interface PluginStorage {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

export interface PluginSessionSummary {
  id: string;
  title: string;
  folder: string;
  status: string;
}

export interface PluginActions {
  rename(sessionId: string, title: string): Promise<void>;
  cancel(sessionId: string): Promise<void>;
  respond(sessionId: string, requestId: string, optionId: string): Promise<void>;
}

export interface Luna {
  version: 1;
  command(command: Command): void;
  button(button: Button): void;
  panel(panel: Panel): void;
  view(view: View): void;
  sidebar(item: SidebarItem): void;
  openView(id: string): void;
  closeView(): void;
  modal(options: ModalOptions): () => void;
  on<E extends keyof PluginEvents>(event: E, handler: Handler<E>): void;
  // Receives unsolicited push events emitted by the plugin's Go program.
  onEvent(event: string, handler: (data: unknown) => unknown): () => void;
  // Asks the plugin's Go program; params and result travel as JSON.
  call(method: string, params?: unknown): Promise<unknown>;
  storage: PluginStorage;
  actions: PluginActions;
  insert(text: string): void;
  send(text: string): Promise<void>;
  session(): { id: string; title: string; folder: string } | null;
  sessions(): PluginSessionSummary[];
  toast(text: string): void;
}

// A plugin's main file: may return what undoes what it did.
export type Plugin = (luna: Luna) => void | (() => void) | Promise<void | (() => void)>;
