import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { getIsElectron } from "@/constants/platform";
import { useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";

function DesktopWorkspaceConnectionStrip({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const status = useHostRuntimeConnectionStatus(serverId);
  const messages = {
    idle: t("devices.status.offline"),
    connecting: t("devices.status.connecting"),
    online: t("devices.details.connected"),
    offline: t("devices.status.offline"),
    error: t("devices.status.error"),
  };

  return (
    <View style={styles.strip}>
      <View style={[styles.dot, status === "online" && styles.online]} />
      <Text accessibilityLiveRegion="polite" style={styles.label}>
        {messages[status]}
      </Text>
    </View>
  );
}

export function WorkspaceConnectionStrip({ serverId }: { serverId: string }) {
  return getIsElectron() ? <DesktopWorkspaceConnectionStrip serverId={serverId} /> : null;
}

const styles = StyleSheet.create((theme) => ({
  strip: {
    alignItems: "center",
    justifyContent: "flex-start",
    flexDirection: "row",
    flexShrink: 0,
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[0.5],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  label: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.foregroundMuted,
  },
  online: {
    backgroundColor: theme.colors.statusSuccess,
  },
}));
