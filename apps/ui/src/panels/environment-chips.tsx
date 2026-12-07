import { memo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useWorkspaceFields } from "@/stores/session-store-hooks";

/** Where the session runs: machine, folder and branch, as quiet chips under the transcript. */
export const EnvironmentChips = memo(function EnvironmentChips({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const directory = useWorkspaceFields(serverId, workspaceId, (w) => w.workspaceDirectory);
  const folder =
    directory
      ?.replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .at(-1) ?? null;
  const branch = useWorkspaceFields(serverId, workspaceId, (w) => w.gitRuntime?.currentBranch);
  return (
    <View style={styles.row} testID="composer-environment-chips">
      <Text style={styles.chip}>Local</Text>
      {folder ? (
        <Text style={styles.chip} numberOfLines={1}>
          {folder}
        </Text>
      ) : null}
      {branch ? (
        <Text style={[styles.chip, styles.mono]} numberOfLines={1}>
          {branch}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], minWidth: 0 },
  chip: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    flexShrink: 1,
  },
  mono: { fontFamily: theme.fontFamily.mono },
}));
