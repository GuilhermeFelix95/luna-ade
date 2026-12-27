// What a project's icon says in the collapsed bar: someone asking for the user
// comes before someone working.
export function projectStatus(sessions: { status: string }[]) {
  if (sessions.some((s) => s.status === 'waiting_approval')) return 'waiting';
  return sessions.some((s) => s.status === 'running' || s.status === 'starting') ? 'running' : '';
}
