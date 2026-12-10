import { FolderTree, GitCompareArrows } from "lucide-react-native";
import { useMemo } from "react";
import { CollapsedRail, type CollapsedRailItem } from "@/components/ui/collapsed-rail";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePanelStore } from "@/stores/panel-store";
import {
  openExplorerSidebarView,
  useIsExplorerSidebarOpen,
  type ExplorerSidebarView,
} from "@/workspace-tabs/explorer-sidebar";

/** Desktop Explorer while closed: a slim rail that opens straight into a view. The header toggle expands it. */
export function ExplorerCollapsedRail({ workspaceKey }: { workspaceKey: string | null }) {
  const items = useMemo(() => {
    const query = { isCompact: false, workspaceKey };
    const view = (key: ExplorerSidebarView, label: string, icon: CollapsedRailItem["icon"]) => ({
      key,
      label,
      icon,
      onPress: () => openExplorerSidebarView({ ...query, view: key }),
    });
    return [view("changes", "Diff", GitCompareArrows), view("files", "Arquivos", FolderTree)];
  }, [workspaceKey]);
  const isCompact = useIsCompactFormFactor();
  const isOpen = useIsExplorerSidebarOpen({ isCompact, workspaceKey });
  const focusMode = usePanelStore((state) => state.desktop.focusModeEnabled);
  if (isCompact || isOpen || focusMode) return null;
  return <CollapsedRail testID="explorer-collapsed-rail" items={items} />;
}
