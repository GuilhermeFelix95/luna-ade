import { memo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import { useIsCompactFormFactor } from "@/constants/layout";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  claude: "Claude Code",
  "claude-code": "Claude Code",
  codex: "Codex",
  copilot: "Copilot",
  opencode: "OpenCode",
  pi: "Pi",
  antigravity: "Antigravity",
  "muse-code": "Muse Code",
};

function formatProviderName(provider: string): string {
  const normalized = provider.trim().toLowerCase();
  if (PROVIDER_DISPLAY_NAMES[normalized]) {
    return PROVIDER_DISPLAY_NAMES[normalized];
  }
  return provider
    .split(/[-_\s]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Inline `Provider • Status` indicator for the workspace header on wide screens. */
export const WorkspaceHeaderAgentStatus = memo(function WorkspaceHeaderAgentStatus({
  serverId,
  tab,
}: {
  serverId: string;
  tab: WorkspaceTabDescriptor | null;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const agentId = tab?.target.kind === "agent" ? tab.target.agentId : null;
  const agent = useSessionStore(
    useShallow((state) => {
      if (!agentId) return null;
      const session = state.sessions[serverId];
      const current = session?.agents?.get(agentId) ?? session?.agentDetails?.get(agentId) ?? null;
      if (!current) return null;
      return {
        provider: current.provider,
        status: current.status,
        pendingPermissionCount: current.pendingPermissions.length,
        requiresAttention: current.requiresAttention,
        isTurnActive: selectAgentTurnPresentation(session, agentId).isActive,
      };
    }),
  );

  if (isCompact || !agentId || !agent) {
    return null;
  }

  let dotTone: "running" | "approval" | "error" | "done" = "done";
  let statusLabel = t("agentList.status.idle");
  if (agent.pendingPermissionCount > 0 || agent.requiresAttention) {
    dotTone = "approval";
    statusLabel = t("agentList.badges.attention");
  } else if (agent.isTurnActive || agent.status === "running" || agent.status === "initializing") {
    dotTone = "running";
    statusLabel = t("agentList.status.running");
  } else if (agent.status === "error") {
    dotTone = "error";
    statusLabel = t("agentList.status.error");
  }

  return (
    <View style={styles.container} testID="workspace-header-agent-status">
      <View style={[styles.dot, styles[`dot_${dotTone}`]]} />
      <Text style={styles.label} numberOfLines={1}>
        {`${formatProviderName(agent.provider)} • ${statusLabel}`}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginRight: theme.spacing[1],
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
  },
  dot_running: {
    backgroundColor: theme.colors.foreground,
  },
  dot_approval: {
    backgroundColor: theme.colors.foregroundMuted,
  },
  dot_error: {
    backgroundColor: theme.colors.destructive,
  },
  dot_done: {
    backgroundColor: theme.colors.success,
  },
  label: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
