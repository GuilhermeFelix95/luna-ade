export type OnboardingAgentInstallation =
  | { status: "installed"; version: string | null }
  | { status: "not_installed" }
  | { status: "unknown" };

export interface OnboardingAgent {
  provider: string;
  label: string;
  installation: OnboardingAgentInstallation;
}

export interface OnboardingProject {
  key: string;
  label: string;
  serverId: string;
  projectId: string;
  repoRoot: string;
}

export type OnboardingScan =
  | { status: "ready"; agents: readonly OnboardingAgent[] }
  | { status: "no_host" }
  | { status: "failed" };

export type OnboardingErrorReason = "no_host" | "failed";

export type OnboardingTarget =
  | { kind: "project"; project: OnboardingProject }
  | { kind: "folder" }
  | { kind: "skip" };

export type OnboardingState =
  | { step: "asking" }
  | { step: "scanning" }
  | { step: "error"; reason: OnboardingErrorReason }
  | { step: "noAgents" }
  | { step: "agents"; agents: readonly OnboardingAgent[] }
  | { step: "manual" }
  | { step: "done"; target: OnboardingTarget };

export type OnboardingEvent =
  | { type: "look" }
  | { type: "choose" }
  | { type: "scanned"; scan: OnboardingScan }
  | { type: "pickProject"; project: OnboardingProject }
  | { type: "pickFolder" }
  | { type: "skip" };

export const ONBOARDING_INITIAL_STATE: OnboardingState = { step: "asking" };

/** Agents worth offering: installed, or installed-but-unknown on hosts that cannot report it. */
function hasUsableAgent(agents: readonly OnboardingAgent[]): boolean {
  return agents.some((agent) => agent.installation.status !== "not_installed");
}

function stateAfterScan(scan: OnboardingScan): OnboardingState {
  if (scan.status === "no_host") return { step: "error", reason: "no_host" };
  if (scan.status === "failed") return { step: "error", reason: "failed" };
  if (!hasUsableAgent(scan.agents)) return { step: "noAgents" };
  return { step: "agents", agents: scan.agents };
}

/**
 * Pure transitions. An event the current step does not offer returns the state unchanged, so a
 * double tap or a late scan result cannot move the chat somewhere it was not asked to go.
 */
export function reduceOnboarding(state: OnboardingState, event: OnboardingEvent): OnboardingState {
  if (event.type === "skip") {
    return state.step === "done" ? state : { step: "done", target: { kind: "skip" } };
  }
  switch (state.step) {
    case "asking":
      return reduceAsking(state, event);
    case "scanning":
      return event.type === "scanned" ? stateAfterScan(event.scan) : state;
    case "error":
      return event.type === "choose" ? { step: "manual" } : state;
    case "agents":
    case "manual":
      return reduceChoosing(state, event);
    case "noAgents":
    case "done":
      return state;
  }
}

function reduceAsking(state: OnboardingState, event: OnboardingEvent): OnboardingState {
  if (event.type === "look") return { step: "scanning" };
  if (event.type === "choose") return { step: "manual" };
  return state;
}

function reduceChoosing(state: OnboardingState, event: OnboardingEvent): OnboardingState {
  if (event.type === "pickProject") {
    return { step: "done", target: { kind: "project", project: event.project } };
  }
  if (event.type === "pickFolder") return { step: "done", target: { kind: "folder" } };
  return state;
}
