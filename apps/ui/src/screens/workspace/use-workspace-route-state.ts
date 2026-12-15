import { useMemo } from "react";
import { useHostRuntimeConnectionStatus, useHostRuntimeLastError } from "@/runtime/host-runtime";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import type { WorkspaceRecoveryModel } from "@/workspace-recovery/model";
import { resolveWorkspaceRouteState } from "./workspace-route-state";

export function useWorkspaceRouteState(input: {
  serverId: string;
  hostName: string;
  workspace: WorkspaceDescriptor | null;
  hasHydratedWorkspaces: boolean;
  hasRestoredCachedDirectory: boolean;
  recovery: WorkspaceRecoveryModel;
}) {
  const connectionStatus = useHostRuntimeConnectionStatus(input.serverId);
  const lastError = useHostRuntimeLastError(input.serverId);

  return useMemo(
    () =>
      resolveWorkspaceRouteState({
        hostName: input.hostName,
        connectionStatus,
        lastError,
        workspace: input.workspace,
        hasHydratedWorkspaces: input.hasHydratedWorkspaces,
        hasRestoredCachedDirectory: input.hasRestoredCachedDirectory,
        recovery: input.recovery,
      }),
    [
      input.hostName,
      connectionStatus,
      lastError,
      input.workspace,
      input.hasHydratedWorkspaces,
      input.hasRestoredCachedDirectory,
      input.recovery,
    ],
  );
}
