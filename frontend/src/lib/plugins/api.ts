// What a plugin gets (specs/plugins.md), version 1.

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

export interface Luna {
  version: 1;
  command(command: Command): void;
  button(button: Button): void;
  panel(panel: Panel): void;
  on<E extends keyof PluginEvents>(event: E, handler: Handler<E>): void;
  // Asks the plugin's Go program; params and result travel as JSON.
  call(method: string, params?: unknown): Promise<unknown>;
  insert(text: string): void;
  send(text: string): Promise<void>;
  session(): { id: string; title: string; folder: string } | null;
  toast(text: string): void;
}

// A plugin's main file: may return what undoes what it did.
export type Plugin = (luna: Luna) => void | (() => void) | Promise<void | (() => void)>;
