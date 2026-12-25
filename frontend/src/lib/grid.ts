// The panes of the grid are keys: a session's id, or the draft of a new session,
// written as its project's id, followed by ~n when the project has more than one.
export const maxPanes = 4;

export const projectOf = (key: string) => key.split('~')[0];

// A key for one more new session of the project.
export function freeKey(panes: string[], projectId: string) {
  let key = projectId;
  for (let n = 2; panes.includes(key); n++) key = `${projectId}~${n}`;
  return key;
}

// Puts key where `from` is, unless it already has a pane of its own.
export const shown = (panes: string[], from: string, key: string) =>
  panes.includes(key) ? panes : panes.map((pane) => (pane === from ? key : pane));

// The panes after adding key beside what is on screen.
export function added(panes: string[], current: string, key: string) {
  const all = panes.length ? panes : [current];
  return all.includes(key) || all.length >= maxPanes ? all : [...all, key];
}

// Drops the panes of sessions and projects that are gone.
export function alive(
  panes: string[],
  sessions: { id: string; archivedAt?: unknown }[],
  projectIds: string[],
) {
  const ids = new Set(sessions.filter((s) => !s.archivedAt).map((s) => s.id));
  return panes.filter((key) => ids.has(key) || projectIds.includes(projectOf(key)));
}
