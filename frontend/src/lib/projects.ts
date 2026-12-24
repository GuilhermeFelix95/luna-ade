import type { Project, Session } from '../../bindings/luna/internal/core';

// What a new session with no project is written under, in place of a project id.
export const noProject = '-';

// Stands for the sessions with no project where a project is expected.
export const projectless = (id: string, name: string): Project => ({
  id,
  name,
  path: '',
  createdAt: 0,
  missing: false,
  icon: '',
});

// The project worked in last comes first.
export function byRecentUse(projects: Project[], sessions: Session[]) {
  const last = new Map<string, number>();
  for (const s of sessions) {
    last.set(s.projectId, Math.max(last.get(s.projectId) ?? 0, s.createdAt));
  }
  const used = (p: Project) => last.get(p.id) ?? p.createdAt;
  return projects.toSorted((a, b) => used(b) - used(a));
}

export function matching(projects: Project[], query: string) {
  const text = query.trim().toLowerCase();
  return projects.filter((p) => `${p.name}\n${p.path}`.toLowerCase().includes(text));
}
