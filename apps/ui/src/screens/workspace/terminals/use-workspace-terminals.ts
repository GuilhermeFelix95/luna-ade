import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getluna/client/internal/daemon-client";
import type { TerminalProfile } from "@getluna/protocol/messages";
import { resolveTerminalProfileLaunch } from "@getluna/protocol/terminal-profiles";
import { useTranslation } from "react-i18next";
import { useReplicaQuery } from "@/data/query";
import { workspaceTerminalsPushRoute } from "@/data/push-router";
import { getActiveTerminalDefaultColors } from "@/utils/terminal-default-colors";
import {
  buildTerminalsQueryKey,
  canCreateWorkspaceTerminal,
  type ListTerminalsPayload,
  upsertCreatedTerminalPayload,
} from "@/screens/workspace/terminals/state";

export type TerminalTabDestination =
  | { kind: "open"; paneId?: string }
  | { kind: "replace"; tabId: string };

interface PendingTerminalCreateInput {
  destination: TerminalTabDestination;
  profile?: TerminalProfile;
}

interface UseWorkspaceTerminalsInput {
  client: DaemonClient | null;
  isConnected: boolean;
  isRouteFocused: boolean;
  normalizedServerId: string;
  normalizedWorkspaceId: string;
  workspaceDirectory: string | null;
  hasHydratedWorkspaces: boolean;
  isMissingWorkspaceDirectory: boolean;
  onTerminalCreated: (input: { terminalId: string; destination: TerminalTabDestination }) => void;
  onWorkspacePathUnavailable: () => void;
  onTerminalCreateQueued: () => void;
  onTerminalCreateFailed: (reason: string) => void;
}

export function useWorkspaceTerminals(input: UseWorkspaceTerminalsInput) {
  const {
    client,
    isConnected,
    isRouteFocused,
    normalizedServerId,
    normalizedWorkspaceId,
    workspaceDirectory,
    hasHydratedWorkspaces,
    isMissingWorkspaceDirectory,
    onTerminalCreated,
    onWorkspacePathUnavailable,
    onTerminalCreateQueued,
    onTerminalCreateFailed,
  } = input;
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [pendingCreateInput, setPendingCreateInput] = useState<PendingTerminalCreateInput | null>(
    null,
  );
  const canCreateNow = useMemo(
    () => canCreateWorkspaceTerminal({ isRouteFocused, client, isConnected, workspaceDirectory }),
    [isRouteFocused, client, isConnected, workspaceDirectory],
  );
  const queryKey = useMemo(
    () =>
      buildTerminalsQueryKey(normalizedServerId, workspaceDirectory, normalizedWorkspaceId || null),
    [normalizedServerId, normalizedWorkspaceId, workspaceDirectory],
  );
  const paneWorkspaceId = normalizedWorkspaceId || undefined;

  const query = useReplicaQuery({
    queryKey,
    enabled: canCreateNow,
    pushEvent: "terminals_changed",
    meta: workspaceTerminalsPushRoute({
      enabled: canCreateNow,
      serverId: normalizedServerId,
      cwd: workspaceDirectory ?? "",
      ...(paneWorkspaceId ? { workspaceId: paneWorkspaceId } : {}),
    }),
    queryFn: async () => {
      if (!client || !workspaceDirectory) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (paneWorkspaceId) {
        return await client.listTerminals(workspaceDirectory, undefined, {
          workspaceId: paneWorkspaceId,
        });
      }
      return await client.listTerminals(workspaceDirectory, undefined, {});
    },
  });
  const terminals = useMemo(() => query.data?.terminals ?? [], [query.data]);
  const liveTerminalIds = useMemo(() => terminals.map((terminal) => terminal.id), [terminals]);
  // Every workspace terminal is standalone now that workspace scripts are gone.
  const knownTerminalIds = liveTerminalIds;
  const standaloneTerminalIds = liveTerminalIds;

  const createMutation = useMutation({
    mutationFn: async (_input: PendingTerminalCreateInput) => {
      if (!client || !workspaceDirectory) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const profile = _input.profile ? resolveTerminalProfileLaunch(_input.profile, "") : undefined;
      const defaultColors = getActiveTerminalDefaultColors();
      const payload = profile
        ? await client.createTerminal(workspaceDirectory, profile.name, undefined, {
            command: profile.command,
            args: profile.args,
            workspaceId: normalizedWorkspaceId || undefined,
            defaultColors,
          })
        : await client.createTerminal(workspaceDirectory, undefined, undefined, {
            workspaceId: normalizedWorkspaceId || undefined,
            defaultColors,
          });
      // The daemon reports a failed spawn (e.g. a profile command that isn't
      // installed) via payload.error with a null terminal. Surface it instead
      // of silently treating the create as a no-op success.
      if (!payload.terminal && payload.error) {
        throw new Error(payload.error);
      }
      return payload;
    },
    onSuccess: (payload, createInput) => {
      const createdTerminal = payload.terminal;
      if (createdTerminal) {
        queryClient.setQueryData<ListTerminalsPayload>(queryKey, (current) =>
          upsertCreatedTerminalPayload({
            current,
            terminal: createdTerminal,
            workspaceDirectory,
          }),
        );
      }

      void queryClient.invalidateQueries({ queryKey });
      if (createdTerminal) {
        onTerminalCreated({
          terminalId: createdTerminal.id,
          destination: createInput.destination,
        });
      }
    },
    onError: (error: unknown) => {
      onTerminalCreateFailed(error instanceof Error ? error.message : String(error));
    },
  });
  // useMutation returns a new object on every render; depend on its stable
  // mutate and its pending flag so createTerminal keeps its identity.
  const { mutate: mutateCreate, isPending: isCreatePending } = createMutation;
  useEffect(() => {
    if (!pendingCreateInput) {
      return;
    }

    if (canCreateNow && !isCreatePending) {
      const pendingInput = pendingCreateInput;
      setPendingCreateInput(null);
      mutateCreate(pendingInput);
      return;
    }

    if (hasHydratedWorkspaces && isMissingWorkspaceDirectory) {
      setPendingCreateInput(null);
      onWorkspacePathUnavailable();
    }
  }, [
    canCreateNow,
    hasHydratedWorkspaces,
    isCreatePending,
    isMissingWorkspaceDirectory,
    mutateCreate,
    onWorkspacePathUnavailable,
    pendingCreateInput,
  ]);

  const createTerminal = useCallback(
    (createInput: PendingTerminalCreateInput) => {
      if (isCreatePending || pendingCreateInput) {
        return;
      }

      if (canCreateNow) {
        mutateCreate(createInput);
        return;
      }

      if (hasHydratedWorkspaces && isMissingWorkspaceDirectory) {
        onWorkspacePathUnavailable();
        return;
      }

      setPendingCreateInput(createInput);
      onTerminalCreateQueued();
    },
    [
      canCreateNow,
      hasHydratedWorkspaces,
      isCreatePending,
      isMissingWorkspaceDirectory,
      mutateCreate,
      onTerminalCreateQueued,
      onWorkspacePathUnavailable,
      pendingCreateInput,
    ],
  );

  return {
    canCreateNow,
    createMutation,
    createTerminal,
    knownTerminalIds,
    liveTerminalIds,
    pendingCreateInput,
    query,
    queryKey,
    standaloneTerminalIds,
    terminals,
  };
}
