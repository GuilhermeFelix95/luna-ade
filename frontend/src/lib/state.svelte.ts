import { Events } from '@wailsio/runtime';
import { Projects, Sessions } from '../../bindings/luna/internal/app';
import type { Project, Session } from '../../bindings/luna/internal/core';
import { errorText, withStatus } from './view.ts';

export const app = $state({
  projects: [] as Project[],
  sessions: [] as Session[],
  selected: '',
  showArchived: false,
  exitCodes: {} as Record<string, number>,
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

export function listen() {
  return Events.On('session.status', ({ data }) => {
    app.sessions = withStatus(app.sessions, data.sessionId, data.status);
    if (data.status === 'exited') app.exitCodes[data.sessionId] = data.exitCode;
  });
}
