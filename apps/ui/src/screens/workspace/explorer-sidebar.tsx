import { memo, useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { getIsElectron } from "@/constants/platform";
import { createWorkspaceBrowser } from "@/desktop/browser/store";
import { Plus } from "lucide-react-native";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PanelSurface } from "@/components/ui/panel-surface";
import { StyleSheet } from "react-native-unistyles";
import { RetainedPanel } from "@/components/retained-panel";
import { TitlebarDragRegion } from "@/components/desktop/titlebar-drag-region";
import { WorkspacePanelHost } from "@/screens/workspace/workspace-panel-host";
import { deriveWorkspacePaneState } from "@/screens/workspace/workspace-pane-state";
import type { WorkspaceDesktopTabsRowProps } from "@/screens/workspace/workspace-desktop-tabs-row";
import type { WorkspacePaneContentModel } from "@/screens/workspace/workspace-pane-content";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import { useWorkspaceLayoutStore, type SplitPane } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey, type WorkspaceTab } from "@/workspace-tabs/model";
import { HEADER_INNER_HEIGHT, HEADER_INNER_HEIGHT_MOBILE } from "@/constants/layout";
import {
  useCustomDesktopWindowControls,
  WindowChromeRegion,
  WindowChromeSafeArea,
} from "@/utils/desktop-window";
import { OrchestratorSidebarPane } from "@/orchestrator/orchestrator-sidebar-pane";
import { useOrchestratorRuntimeStore } from "@/orchestrator/runtime-store";

interface ExplorerSidebarDockProps extends Pick<
  WorkspaceDesktopTabsRowProps,
  | "setHoveredCloseTabKey"
  | "onCopyResumeCommand"
  | "onCopyAgentId"
  | "onCopyTerminalId"
  | "onReloadAgent"
  | "onRenameTab"
  | "onExitFocusMode"
> {
  onCreateTerminal: (input: { paneId?: string }) => void;
  hoveredCloseTabKey: string | null;
  onCloseTabsToLeft: (tabId: string, tabs: WorkspaceTabDescriptor[]) => Promise<void> | void;
  onCloseTabsToRight: (tabId: string, tabs: WorkspaceTabDescriptor[]) => Promise<void> | void;
  onCloseOtherTabs: (tabId: string, tabs: WorkspaceTabDescriptor[]) => Promise<void> | void;
  pane: SplitPane;
  uiTabs: WorkspaceTab[];
  normalizedServerId: string;
  normalizedWorkspaceId: string;
  isWorkspaceFocused: boolean;
  paneFocusSuspended: boolean;
  closingTabIds: ReadonlySet<string>;
  onSelectTab: (paneId: string, tabId: string) => void;
  onCloseTab: (tabId: string) => Promise<void> | void;
  onReorderTabsInPane: (paneId: string, tabIds: string[]) => void;
  buildPaneContentModel: (input: {
    paneId: string;
    tab: WorkspaceTabDescriptor;
  }) => WorkspacePaneContentModel;
  headerAction?: ReactNode;
}

const InspectorTab = memo(function InspectorTab({
  label,
  selected,
  hasIndicator = false,
  onPress,
}: {
  label: string;
  selected: boolean;
  hasIndicator?: boolean;
  onPress: () => void;
}) {
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const resolveStyle = useCallback(
    ({ hovered }: { hovered?: boolean }) => [
      styles.tab,
      selected && styles.tabActive,
      !selected && hovered && styles.tabHovered,
    ],
    [selected],
  );
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      onPress={onPress}
      style={resolveStyle}
    >
      <Text style={selected ? styles.tabLabelActive : styles.tabLabel}>{label}</Text>
      {hasIndicator ? <View style={styles.segmentIndicatorDot} /> : null}
    </Pressable>
  );
});

/** A dock shell over the shared panel host. It owns no workspace-pane capabilities. */
// Memoized: the workspace screen re-renders when the Explorer opens or closes, and the dock holds
// the whole file and diff tree, which that toggle does not change.
export const ExplorerSidebarDock = memo(function ExplorerSidebarDock({
  pane,
  uiTabs,
  normalizedServerId,
  normalizedWorkspaceId,
  isWorkspaceFocused,
  paneFocusSuspended,
  onSelectTab,
  onCreateTerminal,
  buildPaneContentModel,
  headerAction,
}: ExplorerSidebarDockProps) {
  const { t } = useTranslation();
  const paneState = useMemo(() => deriveWorkspacePaneState({ pane, tabs: uiTabs }), [pane, uiTabs]);
  const tabs = useMemo(() => paneState.tabs.map((tab) => tab.descriptor), [paneState.tabs]);
  // A terminal is one more tab of this pane, opened from the "+" next to the tabs.
  const terminalTab = useMemo(() => tabs.find((tab) => tab.kind === "terminal") ?? null, [tabs]);
  const activeTabId = paneState.activeTabId;
  const activeTabKind = useMemo(
    () => tabs.find((tab) => tab.tabId === activeTabId)?.kind ?? null,
    [activeTabId, tabs],
  );
  const workspaceKey = useMemo(
    () =>
      buildWorkspaceTabPersistenceKey({
        serverId: normalizedServerId,
        workspaceId: normalizedWorkspaceId,
      }),
    [normalizedServerId, normalizedWorkspaceId],
  );

  const openOrSelectKind = useCallback(
    (
      kinds: WorkspaceTabDescriptor["kind"][],
      fallbackTarget: { kind: "changes_tree" } | { kind: "files" },
    ) => {
      const existing = tabs.find((tab) => kinds.includes(tab.kind));
      if (existing) {
        onSelectTab(pane.id, existing.tabId);
        return;
      }
      if (!workspaceKey) return;
      useWorkspaceLayoutStore.getState().openTab({
        workspaceKey,
        target: fallbackTarget,
        intent: "reveal",
        placement: { mode: "pane", paneId: pane.id },
      });
    },
    [onSelectTab, pane.id, tabs, workspaceKey],
  );

  const isOrchestratorSelected = useOrchestratorRuntimeStore((s) =>
    workspaceKey ? Boolean(s.sidebarSelectedByWorkspace[workspaceKey]) : false,
  );
  const isOrchestratorRunning = useOrchestratorRuntimeStore((s) =>
    workspaceKey ? s.sessionsByWorkspace[workspaceKey]?.status === "running" : false,
  );
  const selectOrchestratorInSidebar = useOrchestratorRuntimeStore((s) => s.selectInSidebar);
  const requestOrchestratorModal = useOrchestratorRuntimeStore((s) => s.requestModal);

  const handleSelectChanges = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, false);
    openOrSelectKind(["changes_tree", "working_diff", "commit_diff"], { kind: "changes_tree" });
  }, [openOrSelectKind, selectOrchestratorInSidebar, workspaceKey]);

  const handleSelectFiles = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, false);
    openOrSelectKind(["files", "file"], { kind: "files" });
  }, [openOrSelectKind, selectOrchestratorInSidebar, workspaceKey]);

  // Preview is a browser tab docked in the Explorer; only the desktop app has browser tabs.
  const handleSelectPreview = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, false);
    const existing = tabs.find((tab) => tab.kind === "browser");
    if (existing) {
      onSelectTab(pane.id, existing.tabId);
      return;
    }
    if (!workspaceKey) return;
    const { browserId } = createWorkspaceBrowser();
    useWorkspaceLayoutStore.getState().openTab({
      workspaceKey,
      target: { kind: "browser", browserId },
      intent: "reveal",
      placement: { mode: "pane", paneId: pane.id },
    });
  }, [onSelectTab, pane.id, selectOrchestratorInSidebar, tabs, workspaceKey]);

  const handleSelectTerminal = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, false);
    if (terminalTab) onSelectTab(pane.id, terminalTab.tabId);
  }, [onSelectTab, pane.id, selectOrchestratorInSidebar, terminalTab, workspaceKey]);

  const handleOpenTerminal = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, false);
    onCreateTerminal({ paneId: pane.id });
  }, [onCreateTerminal, pane.id, selectOrchestratorInSidebar, workspaceKey]);

  const handleSelectOrchestrator = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, true);
  }, [selectOrchestratorInSidebar, workspaceKey]);

  const handleOpenOrchestratorCreate = useCallback(() => {
    if (workspaceKey) requestOrchestratorModal(workspaceKey, "create");
  }, [requestOrchestratorModal, workspaceKey]);

  const handleOpenOrchestratorEdit = useCallback(() => {
    if (workspaceKey) requestOrchestratorModal(workspaceKey, "edit");
  }, [requestOrchestratorModal, workspaceKey]);

  const isChangesActive =
    !isOrchestratorSelected &&
    (activeTabKind === "changes_tree" ||
      activeTabKind === "working_diff" ||
      activeTabKind === "commit_diff");
  const isFilesActive =
    !isOrchestratorSelected && (activeTabKind === "files" || activeTabKind === "file");
  // The custom window buttons float over the top-right corner; keep the header action clear of them.
  const windowControls = useCustomDesktopWindowControls();
  const tabRailStyle = useMemo(
    () => [styles.tabRail, windowControls.visible && styles.tabRailClearControls],
    [windowControls.visible],
  );

  const tabStrip = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tabs}
      contentContainerStyle={styles.tabsContent}
    >
      <InspectorTab
        label={t("workspace.tabs.explorerSidebar.changes")}
        selected={isChangesActive}
        onPress={handleSelectChanges}
      />
      <InspectorTab
        label={t("workspace.tabs.explorerSidebar.files")}
        selected={isFilesActive}
        onPress={handleSelectFiles}
      />
      {getIsElectron() ? (
        <InspectorTab
          label="Preview"
          selected={!isOrchestratorSelected && activeTabKind === "browser"}
          onPress={handleSelectPreview}
        />
      ) : null}
      {terminalTab ? (
        <InspectorTab
          label="Terminal"
          selected={!isOrchestratorSelected && activeTabKind === "terminal"}
          onPress={handleSelectTerminal}
        />
      ) : null}
      <InspectorTab
        label="Orquestrador"
        selected={isOrchestratorSelected}
        hasIndicator={isOrchestratorRunning}
        onPress={handleSelectOrchestrator}
      />
    </ScrollView>
  );

  return (
    <RetainedPanel active>
      <WindowChromeRegion corners="top-right">
        <View style={styles.dock} testID="workspace-explorer-sidebar">
          <PanelSurface tone="sidebar" style={styles.inspectorCard}>
            <WindowChromeSafeArea placement="inline" style={tabRailStyle}>
              <TitlebarDragRegion />
              {tabStrip}
              <ToolbarButton
                label="Novo terminal"
                testID="explorer-new-terminal"
                onPress={handleOpenTerminal}
              >
                <DensityIcon icon={Plus} size="md" color="foregroundMuted" />
              </ToolbarButton>
              {headerAction ? <View style={styles.headerAction}>{headerAction}</View> : null}
              <View pointerEvents="none" style={styles.tabRailDivider} />
            </WindowChromeSafeArea>
            <View style={styles.content}>
              {isOrchestratorSelected && workspaceKey ? (
                <OrchestratorSidebarPane
                  serverId={normalizedServerId}
                  workspaceKey={workspaceKey}
                  onOpenCreate={handleOpenOrchestratorCreate}
                  onOpenEdit={handleOpenOrchestratorEdit}
                />
              ) : (
                <WorkspacePanelHost
                  paneId={pane.id}
                  tabs={tabs}
                  activeTabId={activeTabId}
                  normalizedServerId={normalizedServerId}
                  normalizedWorkspaceId={normalizedWorkspaceId}
                  isWorkspaceFocused={isWorkspaceFocused}
                  isPaneFocused={!paneFocusSuspended}
                  buildPaneContentModel={buildPaneContentModel}
                />
              )}
            </View>
          </PanelSurface>
        </View>
      </WindowChromeRegion>
    </RetainedPanel>
  );
});

const styles = StyleSheet.create((theme) => ({
  dock: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    gap: theme.spacing[2],
  },
  inspectorCard: { flex: 1, minHeight: 0 },
  tabRail: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    height: { xs: HEADER_INNER_HEIGHT_MOBILE, md: HEADER_INNER_HEIGHT },
    paddingHorizontal: theme.spacing[3],
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surfaceSidebar,
  },
  tabRailClearControls: { paddingRight: 150 },
  tabs: { flex: 1, minWidth: 0, alignSelf: "stretch" },
  tabsContent: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.spacing[4],
    paddingRight: theme.spacing[2],
  },
  tab: {
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: {
    borderBottomColor: theme.colors.palette.moon[400],
  },
  tabHovered: {},
  tabLabel: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  tabLabelActive: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  segmentIndicatorDot: {
    position: "absolute",
    top: 4,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.palette.moon[400],
  },
  headerAction: {
    marginRight: theme.spacing[1],
  },
  tabRailDivider: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: theme.borderWidth[1],
    backgroundColor: theme.colors.border,
  },
  content: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surfaceSidebar,
  },
}));
