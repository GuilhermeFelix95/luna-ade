const limit = 5;

// The sessions of a project the sidebar lists: the first ones, plus the selected
// one and those waiting for the user.
export function visibleThreads<S extends { id: string; status: string }>(
  list: S[],
  selected: string,
  all: boolean,
): S[] {
  if (all || list.length <= limit + 1) return list;
  return list.filter((s, i) => i < limit || s.id === selected || s.status === 'waiting_approval');
}
