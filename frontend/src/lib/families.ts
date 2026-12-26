type Row = { id: string; branch: string; archivedAt: number };
export function families<T extends Row>(
  list: T[],
  parent: (id: string) => string | null,
  collapsed: Record<string, boolean>,
) {
  const roots = new Set(list.filter((s) => !s.branch && !s.archivedAt).map((s) => s.id));
  const children = new Map<string, T[]>(),
    nested = new Set<string>();
  for (const s of list) {
    if (!s.branch) continue;
    const key = parent(s.id);
    if (!key || !roots.has(key)) continue;
    const group = children.get(key) ?? [];
    group.push(s);
    children.set(key, group);
    nested.add(s.id);
  }
  const rows = list
    .filter((s) => !nested.has(s.id))
    .flatMap((s) => [s, ...(collapsed[s.id] ? [] : (children.get(s.id) ?? []))]);
  return { rows, nested, children };
}
export const parentKey = (id: string) => 'luna:parent:' + id;
