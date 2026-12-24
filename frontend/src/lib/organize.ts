// What follows a file or folder that was renamed, moved or sent to the trash.
import { editKey } from './edits.ts';
import { movedPath, under } from './files.ts';
import { app } from './state.svelte.ts';

// The sessions working in the same folder see the same files.
export const sameFolder = (worktree: string) => app.sessions.filter((s) => s.worktree === worktree);

export function follow(worktree: string, from: string, to: string) {
  for (const { id } of sameFolder(worktree)) {
    const open = app.openFiles[id];
    if (open) app.openFiles[id] = movedPath(open, from, to);
    for (const key of Object.keys(app.edits)) {
      const [owner, path] = key.split('\n');
      if (owner !== id || !under(path, from)) continue;
      app.edits[editKey(id, movedPath(path, from, to))] = app.edits[key];
      delete app.edits[key];
    }
  }
}

export const unsavedUnder = (worktree: string, item: string) =>
  sameFolder(worktree).some(({ id }) =>
    Object.keys(app.edits).some((key) => {
      const [owner, path] = key.split('\n');
      return owner === id && under(path, item);
    }),
  );

// The drafts of what was deleted go with it, as the confirmation said.
export function forget(worktree: string, item: string) {
  for (const { id } of sameFolder(worktree)) {
    if (app.openFiles[id] && under(app.openFiles[id], item)) app.openFiles[id] = '';
    for (const key of Object.keys(app.edits)) {
      const [owner, path] = key.split('\n');
      if (owner === id && under(path, item)) delete app.edits[key];
    }
  }
}
