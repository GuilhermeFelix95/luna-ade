import { usePathname } from "expo-router";
import React, { memo, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { summarizeToolCalls } from "@/tool-calls/detail-level/overview/model";
import { useOverviewSummaryLabel } from "@/tool-calls/detail-level/overview/label";
import type { StreamItem, ToolCallItem } from "@/types/stream";
import { parseHostWorkspaceRouteFromPathname } from "@/utils/host-routes";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { openExplorerSidebarView } from "@/workspace-tabs/explorer-sidebar";
import type { StreamStrategy } from "./strategy";
import { continuesTurn } from "./turn-membership";

/** The agent tool calls of the turn that ends at `startIndex`, walking up through its rows. */
export function collectTurnToolCalls(input: {
  strategy: StreamStrategy;
  items: StreamItem[];
  startIndex: number;
}): ToolCallItem[] {
  const calls: ToolCallItem[] = [];
  let later: StreamItem | null = null;
  for (
    let index = input.startIndex;
    index >= 0 && index < input.items.length;
    index = input.strategy.getNeighborIndex(index, "above")
  ) {
    const item = input.items[index];
    if (!item || (later && !continuesTurn(item, later))) break;
    if (item.kind === "tool_call" && item.payload.source === "agent") calls.push(item);
    later = item;
  }
  return calls;
}

/** Card under a finished turn that says what it read and edited, with a shortcut to the diff. */
export const TurnToolsSummary = memo(function TurnToolsSummary({
  calls,
}: {
  calls: ToolCallItem[];
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const route = parseHostWorkspaceRouteFromPathname(usePathname());
  const summary = useMemo(() => summarizeToolCalls(calls), [calls]);
  const label = useOverviewSummaryLabel(summary);
  const viewDiff = useCallback(() => {
    if (!route) return;
    openExplorerSidebarView({
      isCompact,
      workspaceKey: buildWorkspaceTabPersistenceKey(route),
      view: "changes",
    });
  }, [isCompact, route]);

  if (summary.readFileCount + summary.editedFileCount === 0) return null;
  return (
    <View style={stylesheet.card} testID="turn-tools-summary">
      <Text style={stylesheet.label} numberOfLines={1}>
        {label}
      </Text>
      {summary.editedFileCount > 0 && route ? (
        <Button variant="ghost" size="sm" onPress={viewDiff}>
          {t("message.turnFooter.viewDiff")}
        </Button>
      ) : null}
    </View>
  );
});

const stylesheet = StyleSheet.create((theme) => ({
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    marginBottom: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  label: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
