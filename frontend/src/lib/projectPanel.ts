// The right panel is each project's own: what one has open does not follow the
// user into another.
export type PanelState = { collapsed: boolean; tab: string };

export function switchPanel(
  saved: Record<string, PanelState>,
  from: string | undefined,
  to: string,
  current: PanelState,
): PanelState {
  if (from === undefined) return saved[to] ?? current; // Luna just opened
  saved[from] = current;
  return saved[to] ?? { collapsed: true, tab: current.tab };
}
