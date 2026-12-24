// What is being edited and not saved yet, and how it compares with the disk.

export interface Draft {
  text: string; // as in the editor
  saved: string; // as it was on disk when the edit started
  print: string; // identifies that content
}

export const editKey = (sessionId: string, path: string) => `${sessionId}\n${path}`;

// What happened to the file since the edit started.
export function diskChange(
  draft: Draft | undefined,
  disk: { kind: string; print: string } | null,
): '' | 'changed' | 'gone' {
  if (!draft || !disk) return '';
  if (disk.kind === 'gone') return 'gone';
  return disk.print === draft.print ? '' : 'changed';
}

// The files with something to lose, of the sessions that still exist.
export function unsavedFiles(drafts: Record<string, Draft>, sessions: { id: string }[]) {
  return Object.keys(drafts)
    .map((key) => key.split('\n'))
    .filter(([id]) => sessions.some((s) => s.id === id))
    .map(([, path]) => path);
}
