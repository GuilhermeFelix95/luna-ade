import type { AgentProvider, ProviderSnapshotEntry } from "@getluna/protocol/agent-types";
import type { ProviderInstallation } from "@getluna/protocol/messages";
import type { ProjectSummary } from "@/utils/projects";
import type {
  OnboardingAgent,
  OnboardingAgentInstallation,
  OnboardingProject,
  OnboardingScan,
} from "./script";

export const ONBOARDING_PROJECT_LIMIT = 3;

/**
 * One provider's installation answer. `pending` holds the scan until every answer is in; `failed`
 * means the request itself failed, which is a detection error, not an unknown agent.
 */
export type OnboardingInstallationAnswer =
  | { state: "pending" }
  | { state: "failed" }
  | { state: "answered"; installation: OnboardingAgentInstallation };

export interface OnboardingScanInput {
  serverId: string | null;
  snapshot:
    | { status: "loading" }
    | { status: "failed" }
    /** The host never reported `providersSnapshot`; see `PROVIDERS_SNAPSHOT_WAIT_MS`. */
    | { status: "unsupported" }
    | { status: "ready"; entries: readonly ProviderSnapshotEntry[] };
  answers: ReadonlyMap<AgentProvider, OnboardingInstallationAnswer>;
}

/**
 * A host that does not report installation, or a provider that does not, is "unknown" rather than
 * "not installed": absence of a fact is not evidence the agent is missing.
 */
export function interpretInstallation(
  installation: ProviderInstallation | null,
): OnboardingAgentInstallation {
  const inspection = installation?.inspection;
  if (inspection?.status === "installed") {
    return { status: "installed", version: inspection.version ?? null };
  }
  if (inspection?.status === "not_installed") return { status: "not_installed" };
  return { status: "unknown" };
}

export function deriveOnboardingScan(input: OnboardingScanInput): OnboardingScan | null {
  if (input.serverId === null) return { status: "no_host" };
  if (input.snapshot.status === "failed" || input.snapshot.status === "unsupported") {
    return { status: "failed" };
  }
  if (input.snapshot.status === "loading") return null;

  const pairs = input.snapshot.entries
    .filter((entry) => entry.enabled)
    .map(
      (entry): EntryAnswer => ({
        entry,
        answer: input.answers.get(entry.provider) ?? { state: "pending" },
      }),
    );

  if (pairs.some(({ answer }) => answer.state === "failed")) return { status: "failed" };
  if (pairs.some(({ answer }) => answer.state === "pending")) return null;

  return { status: "ready", agents: pairs.map(agentFrom) };
}

interface EntryAnswer {
  entry: ProviderSnapshotEntry;
  answer: OnboardingInstallationAnswer;
}

function agentFrom({ entry, answer }: EntryAnswer): OnboardingAgent {
  return {
    provider: entry.provider,
    label: entry.label ?? entry.provider,
    installation: answer.state === "answered" ? answer.installation : { status: "unknown" },
  };
}

/** Each project opens on its first online host; projects with no online host are left out. */
export function deriveOnboardingProjects(projects: readonly ProjectSummary[]): OnboardingProject[] {
  const onboardingProjects: OnboardingProject[] = [];
  for (const project of projects) {
    const host = project.hosts.find((entry) => entry.isOnline);
    if (!host) continue;
    onboardingProjects.push({
      key: project.viewKey,
      label: project.projectCustomName ?? project.projectName,
      serverId: host.serverId,
      projectId: host.projectId,
      repoRoot: host.repoRoot,
    });
    if (onboardingProjects.length === ONBOARDING_PROJECT_LIMIT) break;
  }
  return onboardingProjects;
}
