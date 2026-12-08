interface TabLike {
  tabId: string;
  kind: string;
}

export type SidebarTerminalAction = { kind: "select"; tabId: string } | { kind: "create" };

// The sidebar's Terminal button shows a terminal. An existing terminal tab is selected; otherwise
// one is created. A `new_tab` launcher is never reused: it would show the launcher, not a terminal.
export function resolveSidebarTerminalAction(tabs: readonly TabLike[]): SidebarTerminalAction {
  const existing = tabs.find((tab) => tab.kind === "terminal");
  return existing ? { kind: "select", tabId: existing.tabId } : { kind: "create" };
}
