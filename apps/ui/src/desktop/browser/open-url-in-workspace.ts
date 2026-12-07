import { getIsElectron } from "@/constants/platform";
import { createWorkspaceBrowser, getBrowserRecord, useBrowserStore } from "@/desktop/browser/store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

const MUSE_WEB_URL = "https://muse.ai";

/** Opens a URL in a Luna browser tab of one workspace. Only the desktop app has those tabs. */
export function openUrlInWorkspaceBrowser({
  serverId,
  workspaceId,
  url,
  appMode,
  appTitle,
}: {
  serverId: string;
  workspaceId: string;
  url: string;
  appMode?: boolean;
  appTitle?: string;
}): void {
  if (!getIsElectron()) return;
  const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  if (!workspaceKey) return;
  const { browserId } = createWorkspaceBrowser({ initialUrl: url, appMode, appTitle });
  useWorkspaceLayoutStore.getState().openTab({
    workspaceKey,
    target: { kind: "browser", browserId },
    intent: "reveal",
  });
}

/** Opens or focuses an existing `muse.ai` app tab (without address bar) inside the active workspace. */
export function openOrFocusMuseInWorkspaceBrowser({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}): boolean {
  if (!getIsElectron()) return false;
  const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  if (!workspaceKey) return false;

  const store = useWorkspaceLayoutStore.getState();
  const tabs = store.getWorkspaceTabs(workspaceKey);
  for (const tab of tabs) {
    if (tab.target.kind !== "browser") continue;
    const record = getBrowserRecord(tab.target.browserId);
    const currentUrl = record?.url ?? "";
    if (currentUrl.startsWith(MUSE_WEB_URL) || currentUrl.startsWith("https://www.muse.ai")) {
      if (!record?.appMode) {
        useBrowserStore.getState().updateBrowser(tab.target.browserId, {
          appMode: true,
          appTitle: "Muse",
        });
      }
      store.openTab({
        workspaceKey,
        target: { kind: "browser", browserId: tab.target.browserId },
        intent: "reveal",
      });
      return true;
    }
  }

  openUrlInWorkspaceBrowser({
    serverId,
    workspaceId,
    url: MUSE_WEB_URL,
    appMode: true,
    appTitle: "Muse",
  });
  return true;
}
