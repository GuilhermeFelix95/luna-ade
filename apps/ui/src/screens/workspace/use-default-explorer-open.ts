import { useEffect } from "react";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";

/**
 * Visual Trilho: on wide layouts the Explorer is open the first time a workspace is shown.
 * A workspace that already has an Explorer pane (open or closed by the user) is left alone.
 */
export function useDefaultExplorerOpen(input: {
  workspaceKey: string | null;
  isCompact: boolean;
  hydrated: boolean;
  focused: boolean;
}): void {
  const { workspaceKey, isCompact, hydrated, focused } = input;
  useEffect(() => {
    if (!workspaceKey || isCompact || !hydrated || !focused) return;
    const store = useWorkspaceLayoutStore.getState();
    if (store.explorerSidebarPaneIdByWorkspace[workspaceKey] !== undefined) return;
    store.showExplorerSidebar(workspaceKey);
  }, [workspaceKey, isCompact, hydrated, focused]);
}
