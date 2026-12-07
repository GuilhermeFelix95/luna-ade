import { collectAllPanes, findPaneContainingTab } from "@/stores/workspace-layout-actions";
import {
  resolveExplorerSidebarPaneId,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

function getMainPanes(workspaceKey: string) {
  const store = useWorkspaceLayoutStore.getState();
  const layout = store.layoutByWorkspace[workspaceKey];
  if (!layout) return { layout: null, explorerPaneId: null, mainPanes: [] };
  const explorerPaneId = resolveExplorerSidebarPaneId(
    layout,
    store.explorerSidebarPaneIdByWorkspace[workspaceKey],
  );
  const mainPanes = collectAllPanes(layout.root).filter((pane) => pane.id !== explorerPaneId);
  return { layout, explorerPaneId, mainPanes };
}

export function isBrowserSplitWithChat(input: {
  serverId: string;
  workspaceId: string;
  tabId: string;
}): boolean {
  const workspaceKey = buildWorkspaceTabPersistenceKey({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
  });
  if (!workspaceKey) return false;
  const { layout, mainPanes } = getMainPanes(workspaceKey);
  if (!layout || mainPanes.length <= 1) return false;
  const browserPane = findPaneContainingTab(layout.root, input.tabId);
  return Boolean(browserPane && mainPanes.some((pane) => pane.id !== browserPane.id));
}

export function toggleBrowserSplitWithChat(input: {
  serverId: string;
  workspaceId: string;
  tabId: string;
}): void {
  const workspaceKey = buildWorkspaceTabPersistenceKey({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
  });
  if (!workspaceKey) return;

  const store = useWorkspaceLayoutStore.getState();
  const { layout, mainPanes } = getMainPanes(workspaceKey);
  if (!layout) return;

  const browserPane = findPaneContainingTab(layout.root, input.tabId);
  if (!browserPane) return;

  const otherMainPane = mainPanes.find((pane) => pane.id !== browserPane.id);
  if (otherMainPane) {
    store.moveTabToPane(workspaceKey, input.tabId, otherMainPane.id);
    return;
  }

  if (browserPane.tabIds.length <= 1) {
    store.openTab({
      workspaceKey,
      target: { kind: "draft", draftId: `draft_${Date.now()}` },
      intent: "background",
      placement: { mode: "pane", paneId: browserPane.id },
    });
  }

  store.splitPane(workspaceKey, {
    tabId: input.tabId,
    targetPaneId: browserPane.id,
    position: "right",
    newPaneShare: 0.75,
  });
}
