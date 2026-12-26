type Row = { id: string; branch: string; archivedAt: number };
export function families<T extends Row>(
  list: T[],
  parent: (id: string) => string | null,
  collapsed: Record<string, boolean>,
) {
  const roots = new Set(
    list.filter((s) => !s.archivedAt && (!s.branch || !parent(s.id))).map((s) => s.id),
  );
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

const parentKey = (id: string) => 'luna:parent:' + id;

// Links that older versions kept in the browser move to the database, once.
export async function moveParents(
  list: { id: string; parentId: string }[],
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  save: (id: string, parentId: string) => PromiseLike<unknown>,
) {
  let moved = false;
  for (const { id, parentId } of list) {
    const old = storage.getItem(parentKey(id));
    if (!old) continue;
    if (!parentId) {
      try {
        await save(id, old);
        moved = true;
      } catch {
        // The conversation is gone: the session stays on its own.
      }
    }
    storage.removeItem(parentKey(id));
  }
  return moved;
}
