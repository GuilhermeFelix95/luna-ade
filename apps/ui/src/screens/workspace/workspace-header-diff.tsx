import { memo, useCallback } from "react";
import { WorkspaceDiffStatPill } from "@/composer/diff-stat-pill";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSettings } from "@/hooks/use-settings";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { openComposerChanges } from "@/workspace-tabs/open-supporting-view";

/** The `+N −M` counter in the workspace header. Opens the diff in the right sidebar. */
export const WorkspaceHeaderDiff = memo(function WorkspaceHeaderDiff({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const isCompact = useIsCompactFormFactor();
  const openInSidePane = useSettings((settings) => settings.openInSidePane);
  const handlePress = useCallback(() => {
    openComposerChanges({
      isCompact,
      workspaceKey: buildWorkspaceTabPersistenceKey({ serverId, workspaceId }),
      preferences: openInSidePane,
    });
  }, [isCompact, openInSidePane, serverId, workspaceId]);
  return (
    <WorkspaceDiffStatPill serverId={serverId} workspaceId={workspaceId} onPress={handlePress} />
  );
});
