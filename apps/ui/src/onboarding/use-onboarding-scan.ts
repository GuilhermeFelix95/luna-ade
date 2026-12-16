import { useEffect, useMemo, useState } from "react";
import type { DaemonClient } from "@getluna/client/internal/daemon-client";
import type {
  AgentProvider,
  ProviderSnapshotEntry,
} from "@getluna/protocol/agent-types";
import type { ProviderInstallation } from "@getluna/protocol/messages";
import { useFetchQueries } from "@/data/query";
import { useProjects } from "@/hooks/use-projects";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useEarliestOnlineHostServerId } from "@/runtime/use-earliest-online-host";
import {
  deriveOnboardingProjects,
  deriveOnboardingScan,
  interpretInstallation,
  type OnboardingInstallationAnswer,
  type OnboardingScanInput,
} from "./scan-model";
import type { OnboardingProject, OnboardingScan } from "./script";

/** A host that never reports `providersSnapshot` would otherwise keep the scan loading forever. */
export const PROVIDERS_SNAPSHOT_WAIT_MS = 3_000;

async function inspectInstallation(
  client: DaemonClient | null,
  provider: AgentProvider
): Promise<ProviderInstallation | null> {
  if (!client) throw new Error("Onboarding scan ran without a host client");
  const result = await client.inspectProviderInstallation(provider);
  if (result.error) throw new Error(result.error);
  return result.installation;
}

function useWaitExpired(active: boolean, waitMs: number): boolean {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setExpired(true), waitMs);
    return () => clearTimeout(timer);
  }, [active, waitMs]);
  return active && expired;
}

function snapshotInput(input: {
  error: string | null;
  entries: readonly ProviderSnapshotEntry[] | undefined;
  unsupportedAfterWait: boolean;
}): OnboardingScanInput["snapshot"] {
  if (input.error) return { status: "failed" };
  if (input.entries) return { status: "ready", entries: input.entries };
  if (input.unsupportedAfterWait) return { status: "unsupported" };
  return { status: "loading" };
}

interface InstallationQueryState {
  isError: boolean;
  isSuccess: boolean;
  data: ProviderInstallation | null | undefined;
}

function answerFor(
  supported: boolean,
  query: InstallationQueryState | undefined
): OnboardingInstallationAnswer {
  if (!supported)
    return { state: "answered", installation: { status: "unknown" } };
  if (query?.isError) return { state: "failed" };
  if (query?.isSuccess) {
    return {
      state: "answered",
      installation: interpretInstallation(query.data ?? null),
    };
  }
  return { state: "pending" };
}

/**
 * The agents on the first online host, or null while the answer is still arriving. Hosts without
 * `providerInstallation` report every agent as unknown rather than missing.
 */
export function useOnboardingScan(enabled: boolean): OnboardingScan | null {
  const onlineHost = useEarliestOnlineHostServerId();
  const serverId = enabled ? onlineHost : null;
  const snapshot = useProvidersSnapshot(serverId, { cwd: null });
  const supported = useHostFeature(serverId, "providerInstallation");
  const client = useHostRuntimeClient(serverId ?? "");
  const snapshotUnsupportedAfterWait = useWaitExpired(
    serverId !== null &&
      !snapshot.supportsSnapshot &&
      snapshot.entries === undefined,
    PROVIDERS_SNAPSHOT_WAIT_MS
  );
  const providers = useMemo(
    () =>
      (snapshot.entries ?? [])
        .filter((entry) => entry.enabled)
        .map((entry) => entry.provider),
    [snapshot.entries]
  );

  const installationQueries = useFetchQueries(
    providers.map((provider) => ({
      queryKey: ["onboarding", "provider-installation", serverId, provider],
      queryFn: () => inspectInstallation(client, provider),
      enabled: supported && client !== null,
      dataShape: "value" as const,
      staleTimeMs: 0,
    }))
  );

  const answers = new Map<AgentProvider, OnboardingInstallationAnswer>(
    providers.map(
      (provider, index): [AgentProvider, OnboardingInstallationAnswer] => [
        provider,
        answerFor(supported, installationQueries[index]),
      ]
    )
  );

  return enabled
    ? deriveOnboardingScan({
        serverId,
        snapshot: snapshotInput({
          error: snapshot.error,
          entries: snapshot.entries,
          unsupportedAfterWait: snapshotUnsupportedAfterWait,
        }),
        answers,
      })
    : null;
}

/** The projects the first-use chat offers, in the order the project list shows them. */
export function useOnboardingProjects(): OnboardingProject[] {
  const { projects } = useProjects();
  return useMemo(() => deriveOnboardingProjects(projects), [projects]);
}
