import { useSessionStore } from "@/stores/session-store";
import { BranchSwitcher } from "@/components/branch-switcher";
import { hasActiveAgentsInCwd } from "@/git/active-workspace-agents";
import { useCheckoutStatusQuery } from "@/git/use-status-query";

interface ComposerBranchControlProps {
  serverId: string;
  workspaceId: string | null | undefined;
  cwd: string;
}

// Branch switcher for the composer toolbar, next to the folder control. Renders nothing
// until the checkout is known to be a git checkout on a named branch.
export function ComposerBranchControl({ serverId, workspaceId, cwd }: ComposerBranchControlProps) {
  const { status } = useCheckoutStatusQuery({ serverId, cwd });
  const hasActiveAgents = useSessionStore((state) =>
    hasActiveAgentsInCwd(state.sessions[serverId]?.agents.values() ?? [], cwd),
  );

  const branchName =
    status?.currentBranch && status.currentBranch !== "HEAD" ? status.currentBranch : null;
  if (!status?.isGit || !branchName) return null;
  return (
    <BranchSwitcher
      currentBranchName={branchName}
      serverId={serverId}
      workspaceId={workspaceId ?? cwd}
      workspaceDirectory={cwd}
      isGitCheckout
      hasActiveAgents={hasActiveAgents}
      desktopPlacement="top-start"
      testID="composer-branch-switcher"
    />
  );
}
