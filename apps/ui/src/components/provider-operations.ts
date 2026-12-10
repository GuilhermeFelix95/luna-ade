import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { DaemonClient } from "@getluna/client/internal/daemon-client";
import type { ProviderInstallationUpdate } from "@getluna/protocol/messages";

/**
 * Starts the host's update or install for a provider. Both answer with the operation they started
 * or joined; `onStarted` receives it so the view can follow its progress.
 */
export function useStartProviderOperations(input: {
  client: DaemonClient | null;
  provider: string;
  onStarted: (update: ProviderInstallationUpdate | null) => void;
}) {
  const { client, provider, onStarted } = input;
  const { t } = useTranslation();
  const run = async (method: "updateProvider" | "installProvider") => {
    if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
    const result = await client[method](provider);
    if (result.error) throw new Error(result.error);
    return result.update;
  };
  const startUpdate = useMutation({
    mutationFn: () => run("updateProvider"),
    onSuccess: onStarted,
  });
  const startInstall = useMutation({
    mutationFn: () => run("installProvider"),
    onSuccess: onStarted,
  });
  const { mutate: mutateUpdate } = startUpdate;
  const { mutate: mutateInstall } = startInstall;
  return {
    update: useCallback(() => mutateUpdate(), [mutateUpdate]),
    install: useCallback(() => mutateInstall(), [mutateInstall]),
    updateStarting: startUpdate.isPending,
    installStarting: startInstall.isPending,
    error: startUpdate.error?.message ?? startInstall.error?.message ?? null,
  };
}
