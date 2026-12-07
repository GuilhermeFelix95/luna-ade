import { Svg, Path } from "react-native-svg";
import { SERIF_SURFACE_DATASET } from "@/styles/code-surface";
import { SERIF_FONT_STACK } from "@/styles/theme";
import { SidebarViewSlot } from "@/plugins/sidebar-view";
import { useAddHost } from "@/hosts/add-host";
import {
  CalendarClock,
  PanelLeftClose,
  Plus,
  Settings,
  type LucideIcon,
} from "lucide-react-native";
import { useAppSettings } from "@/hooks/use-settings";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet as RNStyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import {
  Gesture,
  type GestureType,
  ScrollView as GHScrollView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  TitlebarDragRegion,
  WINDOW_CONTENT_DATASET,
} from "@/components/desktop/titlebar-drag-region";
import { SidebarCloseButton } from "@/components/headers/sidebar-close-button";
import {
  resolveDesktopSidebarInsetLeft,
  resolveDesktopSidebarInsetTop,
  resolveDesktopSidebarWidth,
} from "@/components/desktop-sidebar-layout";
import {
  useTopBand,
  useWindowLayout,
  useWindowSafeAreaInsets,
  resolveDesktopDivisionLayout,
} from "@/window-layout";
import {
  SIDEBAR_RESIZE_ACTIVATION_OFFSET,
  SIDEBAR_RESIZE_FAIL_OFFSET,
} from "@/components/sidebar-resize-handle-layout";
import { HostPicker } from "@/components/hosts/host-picker";
import { SidebarDisplayPreferencesMenu } from "@/components/sidebar/display-preferences/menu";
import { SidebarSeparator } from "@/components/sidebar/sidebar-separator";
import { SidebarToastRegion } from "@/components/sidebar/sidebar-toast-region";
import { SidebarSelectionHost } from "@/sidebar-selection";
import { SidebarNavRows, useVisibleSidebarNavItems } from "@/components/sidebar/sidebar-nav-rows";
import { SidebarFooterIconHighlight } from "@/components/sidebar/sidebar-footer-icon-highlight";
import {
  resolveSidebarFooterLayout,
  SIDEBAR_FOOTER_ACTIONS,
  type SidebarFooterAction,
} from "@/components/sidebar-footer-layout";
import {
  controlSizingForLayout,
  mapLayout,
  TOOLBAR_CONTROL_SIZES,
} from "@/components/ui/control-geometry";
import { SidebarResizeHandle } from "@/components/sidebar-resize-handle";
import { DensityIcon } from "@/components/ui/density-icon";
import { SidebarSectionHeader } from "@/components/sidebar/sidebar-section-header";
import { Shortcut } from "@/components/ui/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HEADER_INNER_HEIGHT, useIsCompactFormFactor } from "@/constants/layout";
import { isNative as platformIsNative } from "@/constants/platform";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { useImportSession } from "@/hooks/use-import-session";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import {
  type SidebarProjectEntry,
  type SidebarWorkspaceEntry,
} from "@/hooks/use-sidebar-workspaces-list";
import { density } from "@/styles/density";
import { SPACING } from "@/styles/theme";
import { useSidebarModel } from "@/components/sidebar/sidebar-model";
import type { PinnedSidebarGroups } from "@/hooks/use-sidebar-pins";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type { SidebarWorkspaceGroup } from "@/components/sidebar/sidebar-labels";
import type { SidebarProjectIconTarget } from "@/utils/sidebar-project-row-model";
import { type SidebarGroupMode, useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useHosts } from "@/runtime/host-runtime";
import { openOrFocusMuseInWorkspaceBrowser } from "@/desktop/browser/open-url-in-workspace";
import { MuseAccountModal } from "@/provider-settings/internal/muse-account-card";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { builtinSidebarNavLabelKey } from "@/sidebar-nav/model";
import { useSidebarNavItems } from "@/sidebar-nav/use-sidebar-nav-items";
import { usePanelStore } from "@/stores/panel-store";
import { useOwnsWindowChromeCorner, WindowChromeSafeArea } from "@/utils/desktop-window";
import { useCloseAgentListGesture } from "@/mobile-panels/gestures";
import { useLeftPanelWidth } from "@/mobile-panels/provider";
import { MobilePanelOverlay } from "@/mobile-panels/presentation";
import {
  buildHostWorkspaceRoute,
  buildNewWorkspaceRoute,
  buildSchedulesRoute,
  buildSettingsHostSectionRoute,
} from "@/utils/host-routes";
import { ProjectIconView } from "@/components/project-icon-view";
import { useProjectIcons } from "@/projects/icons";
import { projectIconPlaceholderLabelFromDisplayName } from "@/utils/project-display-name";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { UsageSidebarItem, UsageSidebarRoot, useUsageSummary } from "@/usage";
import { SidebarAgentListSkeleton } from "./sidebar-agent-list-skeleton";
import { SidebarCalloutSlot } from "./sidebar-callout-slot";
import { SidebarWorkspaceList } from "./sidebar-workspace-list";
import { GtaViSidebarWallpaper } from "@/components/gta-vi-artwork";

type SidebarTheme = ReturnType<typeof useUnistyles>["theme"];

/** The footer icon line's inset; the overflow layout counts it as space the buttons can't use. */
const FOOTER_ROW_PADDING = SPACING[2];
const MINI_SIDEBAR_WIDTH = 56;

interface SidebarSharedProps {
  theme: SidebarTheme;
  workspaceGroups: SidebarWorkspaceGroup[];
  projectIconTargets: SidebarProjectIconTarget[];
  pinnedGroups: PinnedSidebarGroups;
  projects: SidebarProjectEntry[];
  hasProjectsBeforeFilter: boolean;
  hasActiveProjectFilter: boolean;
  workspaceEntriesByKey: ReadonlyMap<string, SidebarWorkspaceEntry>;
  isInitialLoad: boolean;
  isRevalidating: boolean;
  isManualRefresh: boolean;
  groupMode: SidebarGroupMode;
  collapsedProjectKeys: ReadonlySet<string>;
  shortcutIndexByWorkspaceKey: Map<string, number>;
  toggleProjectCollapsed: (projectViewKey: string) => void;
  handleRefresh: () => void;
  handleOpenProject: () => void;
  handleImportSession: () => void;
  handleSettings: () => void;
  labels: SidebarLabels;
  handleAddHost: () => void;
  handleOpenHostSettings: (serverId: string) => void;
  handleOpenMuseAccount: () => void;
}

interface SidebarLabels {
  addProject: string;
  hosts: string;
  settings: string;
  searchHosts: string;
  usage: string;
  closeSidebar: string;
}

interface MobileSidebarProps extends SidebarSharedProps {
  active: boolean;
  insetsTop: number;
  insetsBottom: number;
  closeSidebar: () => void;
}

interface DesktopSidebarProps extends SidebarSharedProps {
  insetsTop: number;
  active: boolean;
  overlay: boolean;
  collapsed: boolean;
}

export const LeftSidebar = memo(function LeftSidebar({
  active,
  desktopOverlay,
  collapsed = false,
}: {
  active: boolean;
  desktopOverlay: boolean;
  collapsed?: boolean;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const windowInsets = useWindowSafeAreaInsets();
  const isCompactLayout = useIsCompactFormFactor();
  const activeWorkspace = useActiveWorkspaceSelection();
  const hosts = useHosts();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);
  const [museModalOpen, setMuseModalOpen] = useState(false);
  const museServerId = activeWorkspace?.serverId ?? hosts[0]?.serverId ?? "local";

  const {
    projects,
    hasProjectsBeforeFilter,
    resolvedProjectFilters,
    workspaceEntriesByKey,
    isInitialLoad,
    isRevalidating,
    refreshAll,
    workspaceGroups,
    projectIconTargets,
    pinnedGroups,
    collapsedProjectKeys,
    toggleProjectCollapsed,
    groupMode,
    shortcutModel,
  } = useSidebarModel();
  const { shortcutIndexByWorkspaceKey } = shortcutModel;

  const [isManualRefresh, setIsManualRefresh] = useState(false);

  const handleRefresh = useCallback(() => {
    setIsManualRefresh(true);
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!isRevalidating && isManualRefresh) {
      setIsManualRefresh(false);
    }
  }, [isRevalidating, isManualRefresh]);

  const openProjectPicker = useOpenAddProject();
  const { open: openImportSession, sheet: importSessionSheet } = useImportSession();

  // Workspace destinations close the overlay; Settings retains it for the return journey.
  const handleOpenProject = useCallback(() => {
    void openProjectPicker();
  }, [openProjectPicker]);

  const handleSettings = useCallback(() => {
    openSettingsFromSidebar({ workspace: activeWorkspace, isCompact: isCompactLayout });
  }, [activeWorkspace, isCompactLayout]);

  const handleAddHost = useAddHost();
  const handleOpenMuseAccount = useCallback(() => {
    if (
      activeWorkspace?.serverId &&
      activeWorkspace?.workspaceId &&
      openOrFocusMuseInWorkspaceBrowser({
        serverId: activeWorkspace.serverId,
        workspaceId: activeWorkspace.workspaceId,
      })
    ) {
      return;
    }
    setMuseModalOpen(true);
  }, [activeWorkspace?.serverId, activeWorkspace?.workspaceId]);
  const handleCloseMuseAccount = useCallback(() => setMuseModalOpen(false), []);

  const handleOpenHostSettings = useCallback(
    (serverId: string) => {
      openSettingsFromSidebar({
        workspace: activeWorkspace,
        isCompact: isCompactLayout,
        route: buildSettingsHostSectionRoute(serverId, "daemon"),
      });
    },
    [activeWorkspace, isCompactLayout],
  );

  const labels = useMemo(
    (): SidebarLabels => ({
      addProject: t("sidebar.actions.addProject"),
      hosts: t("sidebar.actions.hosts"),
      settings: t("sidebar.actions.settings"),
      searchHosts: t("sidebar.host.searchPlaceholder"),
      usage: t(builtinSidebarNavLabelKey("usage")),
      closeSidebar: t("sidebar.actions.closeSidebar"),
    }),
    [t],
  );

  const sharedProps = {
    theme,
    workspaceGroups,
    projectIconTargets,
    pinnedGroups,
    projects,
    hasProjectsBeforeFilter,
    hasActiveProjectFilter: resolvedProjectFilters.length > 0,
    workspaceEntriesByKey,
    isInitialLoad,
    isRevalidating,
    isManualRefresh,
    groupMode,
    collapsedProjectKeys,
    shortcutIndexByWorkspaceKey,
    toggleProjectCollapsed,
    handleRefresh,
    labels,
  };

  const handlers = {
    handleOpenProject,
    handleImportSession: openImportSession,
    handleSettings,
    handleAddHost,
    handleOpenHostSettings,
    handleOpenMuseAccount,
  };

  return (
    <>
      <RetainedPanelActivity active={active}>
        {isCompactLayout ? (
          <MobileSidebar
            {...sharedProps}
            {...handlers}
            active={active}
            insetsTop={insets.top}
            insetsBottom={insets.bottom}
            closeSidebar={showMobileAgent}
          />
        ) : (
          <DesktopSidebar
            {...sharedProps}
            {...handlers}
            insetsTop={resolveDesktopSidebarInsetTop({
              overlay: desktopOverlay,
              safeAreaTop: insets.top,
              windowSafeAreaTop: windowInsets.top,
            })}
            active={active}
            overlay={desktopOverlay}
            collapsed={collapsed}
          />
        )}
      </RetainedPanelActivity>
      {importSessionSheet}
      <MuseAccountModal
        visible={museModalOpen}
        serverId={museServerId}
        onClose={handleCloseMuseAccount}
      />
    </>
  );
});

function sidebarHostOptionTestID(serverId: string): string {
  return `sidebar-host-row-${serverId}`;
}

function MuseBrandIcon({ size = 16, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path
        transform="scale(0.24)"
        d="M24.6257 16.1214C28.2365 16.1214 30.8187 18.9408 30.8187 23.3643C30.8185 27.7868 30.1055 31.7765 28.9225 40.2466C28.0743 46.1813 26.62 55.2418 26.0132 59.0088C27.1782 56.7815 29.9074 51.5757 30.3914 50.5982C36.1081 39.061 42.0657 28.7544 43.7826 26.0254C46.0594 22.382 48.062 20.9229 51.1597 20.9229C52.7685 20.923 54.6826 21.7357 55.6315 22.819C56.9178 24.2895 57.1859 26.6602 57.1411 29.244C57.0738 33.2073 56.5599 39.5264 55.8553 46.5698C55.5416 49.7057 54.9365 56.1066 54.5288 60.4004C58.1883 53.8532 64.9609 41.8109 67.6921 37.6058C70.0727 33.9402 72.466 31.5797 75.6836 31.5796C78.4595 31.5796 81.8809 33.5416 81.6772 38.7573C81.3774 46.4556 80.2673 63.2232 79.7607 70.7479C83.1662 65.7913 87.6377 58.4543 89.3148 55.6966C91.0104 52.908 92.75 50.6542 95.3898 50.5778C98.0987 50.4995 99.913 52.341 99.9959 55.1839C100.078 58.0277 98.3835 61.2256 96.1344 64.856C93.6937 68.7957 90.9621 73.0123 87.6383 76.9491C84.3148 80.8856 81.2604 83.8782 76.5991 83.8786C72.4243 83.8786 69.4869 81.1043 69.283 76.0254C69.1768 73.364 69.6804 67.6405 70.0602 63.1673C70.5 57.9875 71.0315 52.9861 71.403 49.6786C67.7337 56.3979 60.0101 70.4676 56.5348 75.9603C53.1343 81.3339 51.4774 83.2269 47.8882 83.2275C44.2977 83.2275 42.7226 80.6416 42.6717 76.7497C42.6142 72.5285 45.7852 47.1821 46.8587 38.737C45.1183 42.4616 40.839 51.6056 38.1551 57.0435C35.5587 62.3055 31.204 71.3978 28.0436 76.6357C25.7668 80.4094 23.2092 83.2273 19.4173 83.2275C15.6252 83.2275 13.4847 80.6784 13.4847 76.5788C13.4847 72.4794 14.6716 65.6492 15.9465 57.1777C16.5839 53.0781 17.3108 48.6133 18.1315 43.8761C18.7324 40.448 19.7764 34.4169 20.4183 30.7129C17.502 35.2539 12.2536 43.4278 10.6567 45.8903C8.88113 48.6291 7.28747 50.626 4.64681 50.6266C1.7329 50.6266 0.000532901 48.3522 0 45.7113C0 43.0703 1.34323 41.0344 3.52376 37.4512C6.32403 32.8465 11.3578 26.57 14.1154 23.2747C17.3656 19.3912 20.6139 16.1219 24.6257 16.1214Z"
      />
    </Svg>
  );
}

function FooterIconButton({
  buttonRef,
  onPress,
  testID,
  label,
  icon,
  iconSizeAdjustment = 0,
  shortcutKeys,
}: {
  onPress: () => void;
  testID: string;
  label: string;
  icon: LucideIcon;
  /** Only for a glyph that reads larger than the others at the same size. */
  iconSizeAdjustment?: number;
  shortcutKeys?: ReturnType<typeof useShortcutKeys>;
  buttonRef?: RefObject<View | null>;
}) {
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <Pressable
          ref={buttonRef}
          style={styles.footerIconButton}
          testID={testID}
          nativeID={testID}
          collapsable={false}
          accessible
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={onPress}
        >
          {({ hovered, pressed }) => (
            <>
              <SidebarFooterIconHighlight visible={pressed} />
              <DensityIcon
                icon={icon}
                size="md"
                sizeAdjustment={iconSizeAdjustment}
                color={hovered ? "foreground" : "foregroundMuted"}
              />
            </>
          )}
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="top" align="center" offset={8} testID={`${testID}-tooltip`}>
        <IconTooltipContent label={label} shortcutKeys={shortcutKeys} />
      </TooltipContent>
    </Tooltip>
  );
}

function LunaBrandMark({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="-23.718 -23.718 747.436 747.436" fill="none">
      <Path
        d="M452 44C277 44 131 175 117 350C102 525 233 656 408 656C525 656 627 598 685 496C642 540 569 569 496 569C335 569 219 452 219 306C219 190 277 102 365 58C394 44 423 44 452 44Z"
        fill={color}
      />
    </Svg>
  );
}

function SidebarHostPicker({
  label,
  onAddHost,
  onOpenHostSettings,
}: {
  label: string;
  onAddHost: () => void;
  onOpenHostSettings: (serverId: string) => void;
}) {
  const hosts = useHosts();
  const triggerRef = useRef<View | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const handleSelect = useCallback(
    (id: string) => {
      onOpenHostSettings(id);
    },
    [onOpenHostSettings],
  );

  const handleOpen = useCallback(() => setIsOpen(true), []);
  const hostPillStyle = useCallback(
    ({ hovered }: { hovered?: boolean }) => [
      styles.hostPillButton,
      hovered && styles.hostPillButtonHovered,
    ],
    [],
  );

  const primaryHostLabel = hosts[0]?.label?.trim() || label;

  return (
    <HostPicker
      hosts={hosts}
      value=""
      onSelect={handleSelect}
      open={isOpen}
      onOpenChange={setIsOpen}
      anchorRef={triggerRef}
      includeAddHost
      onAddHost={onAddHost}
      showActiveConnection
      searchable
      title={label}
      desktopPlacement="top-start"
      desktopMinWidth={328}
      addHostTestID="sidebar-host-add"
      hostOptionTestID={sidebarHostOptionTestID}
    >
      <Pressable
        ref={triggerRef}
        onPress={handleOpen}
        testID="sidebar-hosts-trigger"
        accessibilityRole="button"
        accessibilityLabel={label}
        style={hostPillStyle}
      >
        <View style={styles.hostPillDot} />
        <Text style={styles.hostPillLabel} numberOfLines={1}>
          {primaryHostLabel}
        </Text>
      </Pressable>
    </HostPicker>
  );
}

function IconTooltipContent({
  label,
  shortcutKeys,
}: {
  label: string;
  shortcutKeys?: ReturnType<typeof useShortcutKeys>;
}) {
  return (
    <View style={styles.tooltipRow}>
      <Text style={styles.tooltipText}>{label}</Text>
      {shortcutKeys ? <Shortcut chord={shortcutKeys} /> : null}
    </View>
  );
}

function SidebarFooter({
  handleOpenProject: _handleOpenProject,
  handleSettings,
  labels,
  handleAddHost,
  handleOpenHostSettings,
  onBeforeNavigate,
}: {
  handleOpenProject: () => void;
  handleSettings: () => void;
  labels: {
    addProject: string;
    hosts: string;
    settings: string;
    searchHosts: string;
    usage: string;
  };
  handleAddHost: () => void;
  handleOpenHostSettings: (serverId: string) => void;
  onBeforeNavigate?: () => void;
}) {
  const settingsKeys = useShortcutKeys("toggle-settings");
  const isCompactLayout = useIsCompactFormFactor();
  const [rowWidth, setRowWidth] = useState(0);
  const handleRowLayout = useCallback((event: LayoutChangeEvent) => {
    setRowWidth(event.nativeEvent.layout.width);
  }, []);
  const { inline } = useMemo(
    () =>
      resolveSidebarFooterLayout({
        rowWidth,
        controlSize: TOOLBAR_CONTROL_SIZES[controlSizingForLayout(isCompactLayout)],
        rowPadding: FOOTER_ROW_PADDING,
        actions: SIDEBAR_FOOTER_ACTIONS,
      }),
    [rowWidth, isCompactLayout],
  );
  const isInline = (action: SidebarFooterAction) => inline.includes(action);

  // Stitch footer: host indicator on the left, Settings on the right.
  return (
    <UsageSidebarRoot>
      <View style={styles.footerContainer} testID="sidebar-footer">
        <GtaViSidebarWallpaper />
        <SidebarFooterRows onBeforeNavigate={onBeforeNavigate} />
        <View
          style={styles.sidebarFooter}
          onLayout={handleRowLayout}
          testID="sidebar-footer-bottom-line"
        >
          <SidebarHostPicker
            label={labels.hosts}
            onAddHost={handleAddHost}
            onOpenHostSettings={handleOpenHostSettings}
          />
          <View style={styles.footerSpacer} />
          {isInline("settings") ? (
            <FooterIconButton
              onPress={handleSettings}
              testID="sidebar-settings"
              label={labels.settings}
              icon={Settings}
              shortcutKeys={settingsKeys}
            />
          ) : null}
        </View>
      </View>
    </UsageSidebarRoot>
  );
}

/**
 * The footer rows in the user's `sidebarFooterItems` order: the Usage item and plugin rows. The
 * Usage item is left out while it has no summary to show.
 */
function SidebarFooterRows({ onBeforeNavigate }: { onBeforeNavigate?: () => void }) {
  const { items } = useSidebarNavItems("footer");
  const usageSummary = useUsageSummary();
  const rowsRef = useRef<View | null>(null);
  const visibleItems = items.filter(
    (item) => item.visible && (item.kind === "plugin" || usageSummary.length > 0),
  );
  if (visibleItems.length === 0) return null;
  return (
    <>
      <View ref={rowsRef} collapsable={false} style={styles.footerRows}>
        {visibleItems.map((item) =>
          item.kind === "plugin" ? (
            <PluginSidebarItem
              key={item.key}
              group={item.group}
              section="footer"
              fallbackAnchorRef={rowsRef}
              onBeforeNavigate={onBeforeNavigate}
            />
          ) : (
            <UsageSidebarItem key={item.key} sources={usageSummary} />
          ),
        )}
      </View>
      <SidebarSeparator testID="sidebar-footer-separator" />
    </>
  );
}

function MobileSidebar({
  active,
  theme,
  workspaceGroups,
  projectIconTargets,
  pinnedGroups,
  projects,
  hasProjectsBeforeFilter,
  hasActiveProjectFilter,
  workspaceEntriesByKey,
  isInitialLoad,
  isRevalidating,
  isManualRefresh,
  groupMode,
  collapsedProjectKeys,
  shortcutIndexByWorkspaceKey,
  toggleProjectCollapsed,
  handleRefresh,
  handleOpenProject,
  handleImportSession,
  handleSettings,
  labels,
  handleAddHost,
  handleOpenHostSettings,
  handleOpenMuseAccount: _handleOpenMuseAccount,
  insetsTop,
  insetsBottom,
  closeSidebar,
}: MobileSidebarProps) {
  const insets = useSafeAreaInsets();
  const hasActiveHostFilter = useSidebarViewStore((state) => state.hostFilters.length > 0);
  const { gesture: closeGesture, gestureRef: closeGestureRef } = useCloseAgentListGesture();

  const handleWorkspacePress = useCallback(() => {
    closeSidebar();
  }, [closeSidebar]);

  const closeButton = useMemo(
    () => (
      <SidebarCloseButton
        label={labels.closeSidebar}
        onPress={closeSidebar}
        testID="sidebar-close"
        nativeID="sidebar-close"
        style={styles.mobileCloseButton(insets.right)}
      />
    ),
    [labels.closeSidebar, closeSidebar, insets.right],
  );

  const mobileSidebarInsetStyle = useMemo(
    () => ({
      paddingTop: insetsTop,
      paddingBottom: insetsBottom,
      backgroundColor: theme.colors.surfaceSidebar,
    }),
    [insetsTop, insetsBottom, theme.colors.surfaceSidebar],
  );

  const navRows = (
    <SidebarNavRows
      style={styles.mobileNavRowsGroup}
      onBeforeNavigate={closeSidebar}
      firstRowTrailing={closeButton}
    />
  );

  return (
    <MobilePanelOverlay
      panel="agent-list"
      closeGesture={closeGesture}
      panelStyle={mobileSidebarInsetStyle}
    >
      <View style={styles.sidebarContent} pointerEvents="auto">
        <WindowChromeSafeArea placement="below" />
        <SidebarNavScroll closeGestureRef={closeGestureRef}>{navRows}</SidebarNavScroll>

        <SidebarViewSlot dismiss={handleWorkspacePress}>
          <SidebarToastRegion active={active}>
            {isInitialLoad && !hasActiveHostFilter ? (
              <SidebarAgentListSkeleton />
            ) : (
              <SidebarWorkspaceList
                collapsedProjectKeys={collapsedProjectKeys}
                onToggleProjectCollapsed={toggleProjectCollapsed}
                shortcutIndexByWorkspaceKey={shortcutIndexByWorkspaceKey}
                groupMode={groupMode}
                workspaceGroups={workspaceGroups}
                projectIconTargets={projectIconTargets}
                pinnedGroups={pinnedGroups}
                projects={projects}
                hasProjectsBeforeFilter={hasProjectsBeforeFilter}
                hasActiveProjectFilter={hasActiveProjectFilter}
                workspaceEntriesByKey={workspaceEntriesByKey}
                isRefreshing={isManualRefresh && isRevalidating}
                onRefresh={handleRefresh}
                onWorkspacePress={handleWorkspacePress}
                onAddProject={handleOpenProject}
                onImportSession={handleImportSession}
                parentGestureRef={closeGestureRef}
                dragGestureHostActive={active}
                listHeaderComponent={workspacesSectionHeaderElement}
              />
            )}
            <SidebarSelectionHost active={active} workspaceEntriesByKey={workspaceEntriesByKey} />
          </SidebarToastRegion>
        </SidebarViewSlot>

        <SidebarFooter
          handleOpenProject={handleOpenProject}
          handleSettings={handleSettings}
          labels={labels}
          handleAddHost={handleAddHost}
          handleOpenHostSettings={handleOpenHostSettings}
          onBeforeNavigate={closeSidebar}
        />
      </View>
    </MobilePanelOverlay>
  );
}

interface SidebarNavScrollProps {
  closeGestureRef: RefObject<GestureType | undefined>;
  /** Web only: the viewport emits no window regions (see WINDOW_CONTENT_DATASET). */
  windowContent?: boolean;
  children: ReactNode;
}

// The capped, scrolling nav block shared by the mobile and desktop sidebars, with the
// divider below it. The divider is a sibling because Unistyles does not patch the
// gesture-handler ScrollView.
function SidebarNavScroll({ closeGestureRef, windowContent, children }: SidebarNavScrollProps) {
  return (
    <>
      {platformIsNative ? (
        <GHScrollView
          // Same contract as the workspace list: vertical drags scroll the nav
          // block, a clear horizontal intent still activates the close pan.
          simultaneousHandlers={closeGestureRef}
          style={styles.navScroll}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
          testID="sidebar-nav-scroll"
        >
          {children}
        </GHScrollView>
      ) : (
        <ScrollView
          dataSet={windowContent ? WINDOW_CONTENT_DATASET : undefined}
          style={styles.navScroll}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
          testID="sidebar-nav-scroll"
        >
          {children}
        </ScrollView>
      )}
      <SidebarSeparator testID="sidebar-nav-separator" />
    </>
  );
}

function DesktopSidebar({
  theme: _theme,
  workspaceGroups,
  projectIconTargets,
  pinnedGroups,
  projects,
  hasProjectsBeforeFilter,
  hasActiveProjectFilter,
  workspaceEntriesByKey,
  isInitialLoad,
  isRevalidating,
  isManualRefresh,
  groupMode,
  collapsedProjectKeys,
  shortcutIndexByWorkspaceKey,
  toggleProjectCollapsed,
  handleRefresh,
  handleOpenProject,
  handleImportSession,
  handleSettings,
  labels,
  handleAddHost,
  handleOpenHostSettings,
  handleOpenMuseAccount,
  insetsTop,
  active,
  overlay,
  collapsed,
}: DesktopSidebarProps) {
  const { settings } = useAppSettings();
  const ownsTopLeft = useOwnsWindowChromeCorner("top-left");
  const hasActiveHostFilter = useSidebarViewStore((state) => state.hostFilters.length > 0);
  const setSidebarWidth = usePanelStore((state) => state.setSidebarWidth);
  const toggleDesktopAgentList = usePanelStore((state) => state.toggleDesktopAgentList);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const viewportWidth = windowWidth - insets.left - insets.right;
  const divisionLayout = resolveDesktopDivisionLayout({
    geometry: useWindowLayout(),
    windowWidth,
    windowHeight,
    leftInset: insets.left,
    rightInset: insets.right,
  });
  const visibleSidebarWidth = useLeftPanelWidth();
  const reducedMotion = useReducedMotion();

  const closeSidebar = usePanelStore((state) => state.showMobileAgent);
  const { gesture: closeGesture, gestureRef: closeGestureRef } = useCloseAgentListGesture(overlay);

  const isCollapsed = collapsed && !overlay && divisionLayout === null;
  const targetWidth = isCollapsed ? MINI_SIDEBAR_WIDTH : visibleSidebarWidth;
  const startWidth = useSharedValue(targetWidth);
  const resizeWidth = useSharedValue(targetWidth);
  const expandProgress = useSharedValue(isCollapsed ? 0 : 1);
  const prevCollapsedRef = useRef(isCollapsed);
  const [resizePressed, setResizePressed] = useState(false);
  const showResizeGrip = useCallback(() => setResizePressed(true), []);
  const hideResizeGrip = useCallback(() => setResizePressed(false), []);

  useEffect(() => {
    const collapsedChanged = prevCollapsedRef.current !== isCollapsed;
    prevCollapsedRef.current = isCollapsed;
    if (collapsedChanged) {
      if (reducedMotion) {
        resizeWidth.value = targetWidth;
        expandProgress.value = isCollapsed ? 0 : 1;
      } else {
        const timing = { duration: 220, easing: Easing.out(Easing.cubic) };
        resizeWidth.value = withTiming(targetWidth, timing);
        expandProgress.value = withTiming(isCollapsed ? 0 : 1, timing);
      }
      return;
    }
    if (!isCollapsed) {
      resizeWidth.value = visibleSidebarWidth;
    }
  }, [expandProgress, isCollapsed, reducedMotion, resizeWidth, targetWidth, visibleSidebarWidth]);

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(divisionLayout === null && !isCollapsed)
        .hitSlop({ left: 8, right: 8, top: 0, bottom: 0 })
        .onBegin(() => {
          scheduleOnRN(showResizeGrip);
        })
        // Horizontal intent only, so a finger dragging down the touch grip scrolls
        // the workspace list instead of resizing. Anchoring the start width to the
        // activation translation keeps the extra threshold from jumping the edge.
        .activeOffsetX([-SIDEBAR_RESIZE_ACTIVATION_OFFSET, SIDEBAR_RESIZE_ACTIVATION_OFFSET])
        .failOffsetY([-SIDEBAR_RESIZE_FAIL_OFFSET, SIDEBAR_RESIZE_FAIL_OFFSET])
        .onStart((event) => {
          startWidth.value = visibleSidebarWidth - event.translationX;
          resizeWidth.value = visibleSidebarWidth;
        })
        .onUpdate((event) => {
          // Dragging right (positive translationX) increases width
          const newWidth = startWidth.value + event.translationX;
          resizeWidth.value = resolveDesktopSidebarWidth({
            requestedWidth: newWidth,
            viewportWidth,
          });
        })
        .onEnd((_event, success) => {
          if (success) runOnJS(setSidebarWidth)(resizeWidth.value);
        })
        .onFinalize(() => {
          scheduleOnRN(hideResizeGrip);
        }),
    [
      divisionLayout,
      hideResizeGrip,
      isCollapsed,
      resizeWidth,
      setSidebarWidth,
      showResizeGrip,
      startWidth,
      viewportWidth,
      visibleSidebarWidth,
    ],
  );

  const resizeAnimatedStyle = useAnimatedStyle(() => ({
    width: divisionLayout?.sidebarWidth ?? resizeWidth.value,
  }));
  const expandedContentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: expandProgress.value,
  }));
  const railAnimatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - expandProgress.value,
  }));
  const projectIconByProjectViewKey = useProjectIcons({ projects: projectIconTargets });
  const handleMiniNewWorkspace = useCallback(() => router.push(buildNewWorkspaceRoute()), []);
  const handleMiniSchedules = useCallback(() => router.push(buildSchedulesRoute()), []);
  const railProjectItems = useMemo(
    () =>
      projects.map((project) => ({
        project,
        firstWorkspace: project.workspaces[0] ?? null,
        iconDataUri: projectIconByProjectViewKey.get(project.viewKey) ?? null,
        initial: projectIconPlaceholderLabelFromDisplayName(project.projectName)
          .charAt(0)
          .toUpperCase(),
      })),
    [projectIconByProjectViewKey, projects],
  );
  // The panel host gets no width of its own: the dock sizes to this view and the overlay fills the
  // window. A Reanimated width on the host reached Android after React had switched presentation,
  // and a lost update left the workspace at the dock width after the dock collapsed.
  const desktopSidebarStyle = useMemo(
    () => [staticStyles.desktopSidebar, resizeAnimatedStyle],
    [resizeAnimatedStyle],
  );
  const desktopSidebarBorderStyle = useMemo(
    () => [
      styles.desktopSidebarBorder(divisionLayout !== null),
      {
        flex: 1,
        minHeight: 0,
        overflow: "hidden" as const,
        paddingTop: insetsTop,
        paddingBottom: insets.bottom,
        paddingLeft: resolveDesktopSidebarInsetLeft({ overlay, safeAreaLeft: insets.left }),
      },
    ],
    [insetsTop, insets.bottom, insets.left, overlay, divisionLayout],
  );
  const inTopBand = useTopBand() !== null;
  // Windows and Linux draw their window controls top-right, so the sidebar has no chrome
  // row there. The strip above the scrolling rows is then its window drag surface.
  const showsChromeRow = ownsTopLeft;
  // With every top item hidden the sidebar starts at the Workspaces section, as before the
  // nav scroller existed: no strip above it and no divider below it.
  const hasNavRows = useVisibleSidebarNavItems().length > 0;
  const showsDragStrip = hasNavRows && !showsChromeRow && !inTopBand;
  return (
    <MobilePanelOverlay
      panel="agent-list"
      presentation={overlay ? "overlay" : "dock"}
      dockVisible={active}
      closeGesture={closeGesture}
    >
      <Animated.View style={desktopSidebarStyle}>
        <View style={desktopSidebarBorderStyle}>
          <Animated.View
            style={[staticStyles.expandedContent, expandedContentAnimatedStyle]}
            pointerEvents={isCollapsed ? "none" : "auto"}
          >
            <View style={styles.sidebarDragArea}>
              {showsChromeRow ? (
                <View style={styles.desktopChromeRow}>
                  <TitlebarDragRegion />
                </View>
              ) : null}
              {showsDragStrip ? (
                <View style={styles.desktopDragStrip} testID="sidebar-nav-drag-strip">
                  <TitlebarDragRegion />
                </View>
              ) : null}
            </View>
            <View style={styles.brandRow} testID="sidebar-brand">
              <View style={styles.brandTile}>
                <LunaBrandMark color={_theme.colors.accentForeground} />
              </View>
              <View style={styles.brandTitleGroup}>
                <Text style={styles.brandName} dataSet={SERIF_SURFACE_DATASET}>
                  Luna
                </Text>
                <Text style={styles.brandSubtitle}>Local Agent Workspace</Text>
              </View>
              <FooterIconButton
                onPress={handleMiniSchedules}
                testID="sidebar-brand-schedules"
                label="Agendamentos"
                icon={CalendarClock}
              />
              {settings.showMuseInSidebar !== false ? (
                <FooterIconButton
                  onPress={handleOpenMuseAccount}
                  testID="sidebar-brand-muse"
                  label="Conta Muse"
                  icon={MuseBrandIcon as unknown as LucideIcon}
                />
              ) : null}
              <FooterIconButton
                onPress={toggleDesktopAgentList}
                testID="sidebar-collapse-button"
                label="Recolher sidebar"
                icon={PanelLeftClose}
              />
            </View>
            {/* The drag overlay stays above this viewport: Electron does not clip
                app-region rects to scroll viewports, so a scrolled-out row would
                still claim its no-drag rect. */}
            {hasNavRows ? (
              <SidebarNavScroll closeGestureRef={closeGestureRef} windowContent>
                <SidebarNavRows
                  style={styles.sidebarHeaderGroup}
                  onBeforeNavigate={closeSidebar}
                  primaryOnly
                />
              </SidebarNavScroll>
            ) : null}

            <SidebarViewSlot dismiss={closeSidebar}>
              <SidebarToastRegion active={active}>
                {isInitialLoad && !hasActiveHostFilter ? (
                  <SidebarAgentListSkeleton />
                ) : (
                  <SidebarWorkspaceList
                    collapsedProjectKeys={collapsedProjectKeys}
                    onToggleProjectCollapsed={toggleProjectCollapsed}
                    shortcutIndexByWorkspaceKey={shortcutIndexByWorkspaceKey}
                    groupMode={groupMode}
                    workspaceGroups={workspaceGroups}
                    projectIconTargets={projectIconTargets}
                    pinnedGroups={pinnedGroups}
                    projects={projects}
                    hasProjectsBeforeFilter={hasProjectsBeforeFilter}
                    hasActiveProjectFilter={hasActiveProjectFilter}
                    workspaceEntriesByKey={workspaceEntriesByKey}
                    isRefreshing={isManualRefresh && isRevalidating}
                    onRefresh={handleRefresh}
                    onAddProject={handleOpenProject}
                    onImportSession={handleImportSession}
                    onWorkspacePress={closeSidebar}
                    parentGestureRef={closeGestureRef}
                    dragGestureHostActive={active}
                    listHeaderComponent={workspacesSectionHeaderElement}
                  />
                )}
                <SidebarSelectionHost
                  active={active}
                  workspaceEntriesByKey={workspaceEntriesByKey}
                />
              </SidebarToastRegion>
            </SidebarViewSlot>

            <SidebarCalloutSlot />

            <SidebarFooter
              handleOpenProject={handleOpenProject}
              handleSettings={handleSettings}
              labels={labels}
              handleAddHost={handleAddHost}
              handleOpenHostSettings={handleOpenHostSettings}
              onBeforeNavigate={closeSidebar}
            />
          </Animated.View>

          <Animated.View
            style={[
              staticStyles.railOverlay,
              {
                top: insetsTop,
                bottom: insets.bottom,
                left: resolveDesktopSidebarInsetLeft({ overlay, safeAreaLeft: insets.left }),
              },
              railAnimatedStyle,
            ]}
            pointerEvents={isCollapsed ? "auto" : "none"}
            testID="left-sidebar-mini-rail"
          >
            <View style={styles.railTop}>
              <Pressable
                onPress={toggleDesktopAgentList}
                testID="mini-rail-expand"
                accessibilityRole="button"
                accessibilityLabel="Expand sidebar"
                style={styles.brandTile}
              >
                <LunaBrandMark color={_theme.colors.accentForeground} />
              </Pressable>
              <FooterIconButton
                onPress={handleMiniNewWorkspace}
                testID="mini-rail-new-workspace"
                label="Nova sessão"
                icon={Plus}
              />
              <FooterIconButton
                onPress={handleMiniSchedules}
                testID="mini-rail-schedules"
                label="Agendamentos"
                icon={CalendarClock}
              />
              <FooterIconButton
                onPress={handleOpenMuseAccount}
                testID="mini-rail-muse"
                label="Conta Muse"
                icon={MuseBrandIcon as unknown as LucideIcon}
              />
            </View>

            <View style={styles.railDivider} />

            <ScrollView
              style={styles.railProjectsScroll}
              contentContainerStyle={styles.railProjectsContent}
              showsVerticalScrollIndicator={false}
              dataSet={WINDOW_CONTENT_DATASET}
            >
              {railProjectItems.map((item) => (
                <MiniRailProjectItem
                  key={item.project.viewKey}
                  project={item.project}
                  firstWorkspace={item.firstWorkspace}
                  iconDataUri={item.iconDataUri}
                  initial={item.initial}
                  onExpandSidebar={toggleDesktopAgentList}
                />
              ))}
            </ScrollView>

            <View style={styles.railFooter}>
              <FooterIconButton
                onPress={handleSettings}
                testID="mini-rail-settings"
                label={labels.settings}
                icon={Settings}
              />
            </View>
          </Animated.View>

          {!overlay && divisionLayout === null && !isCollapsed ? (
            <SidebarResizeHandle
              edge="right"
              gesture={resizeGesture}
              pressed={resizePressed}
              testID="left-sidebar-resize-handle"
            />
          ) : null}
        </View>
      </Animated.View>
    </MobilePanelOverlay>
  );
}

function MiniRailProjectItem({
  project,
  firstWorkspace,
  iconDataUri,
  initial,
  onExpandSidebar,
}: {
  project: { viewKey: string; projectName: string };
  firstWorkspace: { serverId: string; workspaceId: string } | null;
  iconDataUri: string | null;
  initial: string;
  onExpandSidebar: () => void;
}) {
  const handlePress = useCallback(() => {
    if (firstWorkspace) {
      router.push(buildHostWorkspaceRoute(firstWorkspace.serverId, firstWorkspace.workspaceId));
    } else {
      onExpandSidebar();
    }
  }, [firstWorkspace, onExpandSidebar]);

  const buttonStyle = useCallback(
    ({ pressed }: { pressed: boolean }) => [
      styles.railProjectButton,
      pressed && styles.railProjectButtonPressed,
    ],
    [],
  );

  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <Pressable
          onPress={handlePress}
          style={buttonStyle}
          accessibilityLabel={project.projectName}
        >
          <ProjectIconView
            iconDataUri={iconDataUri}
            initial={initial}
            projectViewKey={project.viewKey}
            size={26}
            textStyle={styles.railProjectInitial}
          />
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="right" align="center" offset={8}>
        <IconTooltipContent label={project.projectName} />
      </TooltipContent>
    </Tooltip>
  );
}

function WorkspacesSectionHeader() {
  return (
    <SidebarSectionHeader title="Sessões">
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <View>
            <SidebarDisplayPreferencesMenu />
          </View>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="center" offset={8}>
          <IconTooltipContent label="Display preferences" />
        </TooltipContent>
      </Tooltip>
    </SidebarSectionHeader>
  );
}

// Stable element so the sidebar list's listHeaderComponent prop keeps identity across
// renders (WorkspacesSectionHeader takes no props).
const workspacesSectionHeaderElement = <WorkspacesSectionHeader />;

// Static styles for Animated.Views — must NOT use Unistyles dynamic theme to
// avoid the "Unable to find node on an unmounted component" crash when Unistyles
// tries to patch the native node that Reanimated also manages.
const staticStyles = RNStyleSheet.create({
  desktopSidebar: {
    position: "relative" as const,
    flex: 1,
    height: "100%" as const,
    minHeight: 0,
    overflow: "hidden" as const,
  },
  expandedContent: {
    flex: 1,
    minHeight: 0,
    maxHeight: "100%" as const,
  },
  railOverlay: {
    position: "absolute" as const,
    right: 0,
    maxHeight: "100%" as const,
    alignItems: "center" as const,
    paddingVertical: 8,
  },
});

const styles = StyleSheet.create((theme) => ({
  // The rows start flush: the chrome row, drag strip, or top band above them gives the inset.
  sidebarHeaderGroup: {
    gap: 2,
    paddingBottom: theme.spacing[1.5],
  },
  desktopDragStrip: {
    position: "relative",
    height: theme.spacing[2],
  },
  // The nav block caps at half the sidebar; a long item list scrolls inside the
  // cap instead of crowding the workspace list off a short screen.
  navScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: "50%",
  },
  mobileNavRowsGroup: {
    paddingTop: theme.spacing[2],
    gap: 2,
    paddingBottom: theme.spacing[1.5],
  },
  sidebarContent: {
    flex: 1,
    minHeight: 0,
  },
  mobileCloseButton: (rightInset: number) => ({
    marginRight: theme.spacing[2] + rightInset,
  }),
  desktopSidebarBorder: (hasDivision: boolean) => ({
    borderRightWidth: hasDivision ? 0 : 1,
    borderRightColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  }),
  sidebarDragArea: {
    position: "relative",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[2],
    paddingBottom: theme.spacing[3],
  },
  brandTile: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  brandTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  brandName: {
    color: theme.colors.foreground,
    fontFamily: SERIF_FONT_STACK,
    fontSize: 17,
    lineHeight: 17,
    fontWeight: theme.fontWeight.semibold,
  },
  brandSubtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: 11,
    marginTop: 2,
  },
  desktopChromeRow: {
    position: "relative",
    height: HEADER_INNER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: "transparent",
  },
  footerContainer: {
    position: "relative",
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  // Buttons sit edge to edge; their own inset spaces the glyphs.
  // As tall as its buttons from the first frame, which places none until the row has measured.
  sidebarFooter: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: mapLayout(density.iconButton, (height) => height + theme.spacing[1.5] * 2),
    paddingHorizontal: FOOTER_ROW_PADDING,
    paddingVertical: theme.spacing[1.5],
  },
  // Pushes Help and Settings to the end of the icon line.
  footerSpacer: {
    flex: 1,
  },
  // Usage and plugin rows sit above the footer's icon line, spaced like the header nav rows.
  footerRows: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    gap: 2,
  },
  footerIconButton: {
    width: density.iconButton,
    height: density.iconButton,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[1],
  },
  hostPillButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
    maxWidth: "75%",
    minWidth: 0,
  },
  hostPillButtonHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  hostPillDot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.success,
    flexShrink: 0,
  },
  hostPillLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    flexShrink: 1,
  },
  tooltipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  tooltipText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.popoverForeground,
  },
  railTop: {
    alignItems: "center",
    gap: 4,
  },
  railDivider: {
    width: 24,
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: 8,
  },
  railProjectsScroll: {
    flex: 1,
    minHeight: 0,
    width: "100%",
  },
  railProjectsContent: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
  railProjectButton: {
    width: 34,
    height: 34,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  railProjectButtonPressed: {
    opacity: 0.75,
  },
  railProjectInitial: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  railFooter: {
    alignItems: "center",
    gap: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
}));
