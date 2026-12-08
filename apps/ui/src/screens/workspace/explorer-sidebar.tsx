import { memo, useCallback, useMemo, type ComponentType, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FolderTree, GitBranch, SquareTerminal, Workflow } from "lucide-react-native";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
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
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import { OrchestratorSidebarPane } from "@/orchestrator/orchestrator-sidebar-pane";
import { resolveSidebarTerminalAction } from "@/screens/workspace/explorer-sidebar-terminal";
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

const ThemedGitBranch = withUnistyles(GitBranch);
const ThemedFolderTree = withUnistyles(FolderTree);
const ThemedSquareTerminal = withUnistyles(SquareTerminal);
const ThemedWorkflow = withUnistyles(Workflow);

const activeIconColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const mutedIconColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

type SegmentIconComponent = ComponentType<{
  size?: number;
  uniProps?: typeof activeIconColorMapping;
}>;

const InspectorSegmentButton = memo(function InspectorSegmentButton({
  label,
  Icon,
  selected,
  hasIndicator = false,
  onPress,
}: {
  label: string;
  Icon: SegmentIconComponent;
  selected: boolean;
  hasIndicator?: boolean;
  onPress: () => void;
}) {
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const resolveStyle = useCallback(
    ({ hovered }: { hovered?: boolean }) => [
      styles.segmentButton,
      selected && styles.segmentButtonActive,
      !selected && hovered && styles.segmentButtonHovered,
    ],
    [selected],
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Pressable
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={accessibilityState}
          onPress={onPress}
          style={resolveStyle}
        >
          <Icon size={15} uniProps={selected ? activeIconColorMapping : mutedIconColorMapping} />
          {hasIndicator ? <View style={styles.segmentIndicatorDot} /> : null}
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={6}>
        <Text style={styles.tooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
});

/** A dock shell over the shared panel host. It owns no workspace-pane capabilities. */
export function ExplorerSidebarDock({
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

  const handleSelectTerminal = useCallback(() => {
    if (workspaceKey) selectOrchestratorInSidebar(workspaceKey, false);
    const action = resolveSidebarTerminalAction(tabs);
    if (action.kind === "select") {
      onSelectTab(pane.id, action.tabId);
      return;
    }
    onCreateTerminal({ paneId: pane.id });
  }, [onCreateTerminal, onSelectTab, pane.id, selectOrchestratorInSidebar, tabs, workspaceKey]);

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
  const isTerminalActive =
    !isOrchestratorSelected && (activeTabKind === "terminal" || activeTabKind === "new_tab");

  return (
    <RetainedPanel active>
      <WindowChromeRegion corners="top-right">
        <View style={styles.dock} testID="workspace-explorer-sidebar">
          <WindowChromeSafeArea placement="inline" style={styles.tabRail}>
            <TitlebarDragRegion />
            <View style={styles.segmentedTrack}>
              <InspectorSegmentButton
                label={t("workspace.tabs.explorerSidebar.changes")}
                Icon={ThemedGitBranch}
                selected={isChangesActive}
                onPress={handleSelectChanges}
              />
              <InspectorSegmentButton
                label={t("workspace.tabs.explorerSidebar.files")}
                Icon={ThemedFolderTree}
                selected={isFilesActive}
                onPress={handleSelectFiles}
              />
              <InspectorSegmentButton
                label={t("workspace.terminal.title", { defaultValue: "Terminal" })}
                Icon={ThemedSquareTerminal}
                selected={isTerminalActive}
                onPress={handleSelectTerminal}
              />
              <InspectorSegmentButton
                label="Orquestrador"
                Icon={ThemedWorkflow}
                selected={isOrchestratorSelected}
                hasIndicator={isOrchestratorRunning}
                onPress={handleSelectOrchestrator}
              />
            </View>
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
        </View>
      </WindowChromeRegion>
    </RetainedPanel>
  );
}

const styles = StyleSheet.create((theme) => ({
  dock: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: theme.colors.surfaceSidebar,
  },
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
  segmentedTrack: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    backgroundColor: theme.colors.surface2,
    padding: 4,
    borderRadius: theme.borderRadius.lg,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 4,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentButtonActive: {
    backgroundColor: theme.colors.surfaceCard,
    ...theme.shadow.sm,
  },
  segmentButtonHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  segmentIndicatorDot: {
    position: "absolute",
    top: 4,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.palette.blue[400],
  },
  tooltipText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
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
