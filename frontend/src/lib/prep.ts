// What a project's preparation does, in a few words; empty if nothing.
export function prepSummary(files: number, command: string) {
  const parts = files ? [files === 1 ? '1 arquivo' : `${files} arquivos`] : [];
  if (command) parts.push(command);
  return parts.join(' · ');
}
