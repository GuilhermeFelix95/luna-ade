import { router } from "expo-router";
import { CalendarClock, Plus, Settings } from "lucide-react-native";
import { memo, useCallback } from "react";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LunaBrandMark } from "@/components/left-sidebar";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { usePanelStore } from "@/stores/panel-store";
import { buildNewWorkspaceRoute, buildSchedulesRoute } from "@/utils/host-routes";

export const APP_RAIL_WIDTH = 48;

const ThemedBrandMark = withUnistyles(LunaBrandMark, (theme) => ({
  color: theme.colors.foreground,
}));

/** Desktop-only 48px icon rail: the brand toggles the session list, then global destinations. */
export const AppRail = memo(function AppRail() {
  const toggleDesktopAgentList = usePanelStore((state) => state.toggleDesktopAgentList);
  const activeWorkspace = useActiveWorkspaceSelection();
  const handleNew = useCallback(() => router.push(buildNewWorkspaceRoute()), []);
  const handleSchedules = useCallback(() => router.push(buildSchedulesRoute()), []);
  const handleSettings = useCallback(
    () => openSettingsFromSidebar({ workspace: activeWorkspace, isCompact: false }),
    [activeWorkspace],
  );

  return (
    <View style={styles.rail} testID="app-rail">
      <ToolbarButton
        label="Sessões"
        tooltipSide="right"
        testID="app-rail-brand"
        onPress={toggleDesktopAgentList}
      >
        <ThemedBrandMark />
      </ToolbarButton>
      <ToolbarButton
        label="Nova sessão"
        tooltipSide="right"
        testID="app-rail-new"
        onPress={handleNew}
      >
        <DensityIcon icon={Plus} size="md" color="foregroundMuted" />
      </ToolbarButton>
      <ToolbarButton
        label="Agendamentos"
        tooltipSide="right"
        testID="app-rail-schedules"
        onPress={handleSchedules}
      >
        <DensityIcon icon={CalendarClock} size="md" color="foregroundMuted" />
      </ToolbarButton>
      <View style={styles.spacer} />
      <ToolbarButton
        label="Configurações"
        tooltipSide="right"
        testID="app-rail-settings"
        onPress={handleSettings}
      >
        <DensityIcon icon={Settings} size="md" color="foregroundMuted" />
      </ToolbarButton>
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  rail: {
    width: APP_RAIL_WIDTH,
    alignItems: "center",
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    backgroundColor: theme.colors.surfaceSidebar,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  },
  spacer: { flex: 1 },
}));
