import { useBrowserStore } from "@/desktop/browser/store";
import type { SplitNode, SplitPane, WorkspaceLayout } from "@/stores/workspace-layout-actions";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import {
  DEFAULT_PANE_ID,
  resolveExplorerSidebarPaneId,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";

function rightPanes(node: SplitNode, hasPaneToLeft = false): SplitPane[] {
  if (node.kind === "pane") {
    return hasPaneToLeft && !node.pane.hidden ? [node.pane] : [];
  }
  return node.group.children.flatMap((child, index) =>
    rightPanes(child, hasPaneToLeft || (node.group.direction === "horizontal" && index > 0)),
  );
}

function browserPaneIn(panes: SplitPane[], tabs: readonly WorkspaceTab[]): SplitPane | undefined {
  const browserTabIds = new Set(
    tabs.filter((tab) => tab.target.kind === "browser").map((tab) => tab.tabId),
  );
  return panes.find((pane) => pane.tabIds.some((tabId) => browserTabIds.has(tabId)));
}

function ordinaryRightPanes(layout: WorkspaceLayout, explorerId: string | null): SplitPane[] {
  return rightPanes(layout.root).filter(
    (pane) => pane.id !== explorerId && pane.id !== DEFAULT_PANE_ID,
  );
}

/** Places a new browser alongside the existing ordinary workspace content. */
export function openWorkspaceBrowserTab(input: {
  workspaceKey: string;
  browserId: string;
  background?: boolean;
}): string | null {
  const { workspaceKey, browserId, background } = input;
  const store = useWorkspaceLayoutStore.getState();
  const layout = store.layoutByWorkspace[workspaceKey];
  const explorerId = layout
    ? resolveExplorerSidebarPaneId(layout, store.explorerSidebarPaneIdByWorkspace[workspaceKey])
    : null;
  const candidates = layout ? ordinaryRightPanes(layout, explorerId) : [];
  const browserPane = browserPaneIn(candidates, store.getWorkspaceTabs(workspaceKey));
  const paneId =
    browserPane?.id ??
    candidates.at(-1)?.id ??
    store.ensureSidePane(workspaceKey, { focus: false });
  const tabId = paneId
    ? store.openTab({
        workspaceKey,
        target: { kind: "browser", browserId },
        intent: background ? "background" : "reveal",
        placement: { mode: "pane", paneId },
      })
    : null;
  if (!tabId) useBrowserStore.getState().removeBrowser(browserId);
  return tabId;
}
