import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { describeRunLine } from "./run-line";
import { useOrchestratorRuntimeStore } from "./runtime-store";
import { useOrchestratorLive } from "./use-orchestrator-live";

/** One line in the orchestrator's chat while it works. Renders nothing in any other chat. */
export const OrchestratorRunLine = memo(function OrchestratorRunLine({
  serverId,
  agentId,
}: {
  serverId: string;
  agentId: string;
}) {
  const workspaceKey = useOrchestratorRuntimeStore(
    (s) =>
      Object.keys(s.sessionsByWorkspace).find(
        (key) => s.sessionsByWorkspace[key]?.agentId === agentId,
      ) ?? null,
  );
  const session = useOrchestratorRuntimeStore((s) =>
    workspaceKey ? (s.sessionsByWorkspace[workspaceKey] ?? null) : null,
  );
  const selectInSidebar = useOrchestratorRuntimeStore((s) => s.selectInSidebar);
  const { roleStates } = useOrchestratorLive(serverId, session);
  const handleOpenPanel = useCallback(() => {
    if (workspaceKey) selectInSidebar(workspaceKey, true);
  }, [selectInSidebar, workspaceKey]);

  if (!session || !workspaceKey) return null;
  return (
    <View style={styles.row} testID="orchestrator-run-line">
      <Text style={styles.text} numberOfLines={1}>
        {describeRunLine(roleStates)}
      </Text>
      <PressHighlight onPress={handleOpenPanel} accessibilityRole="button">
        <Text style={styles.link}>Ver painel</Text>
      </PressHighlight>
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
  },
  text: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    flexShrink: 1,
  },
  link: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    textDecorationLine: "underline",
  },
}));
