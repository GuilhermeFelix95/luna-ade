export function pinOrder<T extends { id: string }>(projects: T[], ids: string[]) {
  const rank = new Map(ids.map((id, i) => [id, i]));
  return [...projects].sort(
    (a, b) => (rank.get(a.id) ?? ids.length) - (rank.get(b.id) ?? ids.length),
  );
}
