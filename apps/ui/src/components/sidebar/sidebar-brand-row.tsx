import { CalendarClock, PanelLeft, Server } from "lucide-react-native";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LunaBrandMark } from "@/components/left-sidebar";
import { DensityIcon } from "@/components/ui/density-icon";
import { SidebarDisplayPreferencesMenu } from "@/components/sidebar/display-preferences/menu";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { Text } from "react-native";

const ThemedBrandMark = withUnistyles(LunaBrandMark, (theme) => ({
  color: theme.colors.foreground,
}));

interface SidebarBrandRowProps {
  onCollapse: () => void;
  onSchedules: () => void;
  onHosts: () => void;
}

/** Top of the sessions panel: the Luna mark and name, then collapse, schedules and hosts. */
export function SidebarBrandRow({ onCollapse, onSchedules, onHosts }: SidebarBrandRowProps) {
  return (
    <View style={styles.row} testID="sidebar-brand">
      <View style={styles.brand}>
        <ThemedBrandMark />
        <Text style={styles.name}>Luna</Text>
      </View>
      <View style={styles.actions}>
        <ToolbarButton label="Agendamentos" testID="sidebar-brand-schedules" onPress={onSchedules}>
          <DensityIcon icon={CalendarClock} size="md" color="foregroundMuted" />
        </ToolbarButton>
        <ToolbarButton label="Hosts" testID="sidebar-brand-hosts" onPress={onHosts}>
          <DensityIcon icon={Server} size="md" color="foregroundMuted" />
        </ToolbarButton>
        <SidebarDisplayPreferencesMenu />
        <ToolbarButton
          label="Recolher sessões"
          testID="sidebar-brand-collapse"
          onPress={onCollapse}
        >
          <DensityIcon icon={PanelLeft} size="md" color="foregroundMuted" />
        </ToolbarButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing[3],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
  brand: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
