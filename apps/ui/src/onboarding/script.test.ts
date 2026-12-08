import { describe, expect, it } from "vitest";
import {
  ONBOARDING_INITIAL_STATE,
  reduceOnboarding,
  type OnboardingAgent,
  type OnboardingProject,
  type OnboardingState,
} from "./script";

const CLAUDE_INSTALLED: OnboardingAgent = {
  provider: "claude",
  label: "Claude Code",
  installation: { status: "installed", version: "2.1.0" },
};
const COPILOT_MISSING: OnboardingAgent = {
  provider: "copilot",
  label: "GitHub Copilot",
  installation: { status: "not_installed" },
};
const OPENCODE_UNKNOWN: OnboardingAgent = {
  provider: "opencode",
  label: "OpenCode",
  installation: { status: "unknown" },
};
const LUNA_PROJECT: OnboardingProject = {
  key: "luna-ade",
  label: "Luna ADE",
  serverId: "local",
  projectId: "project-1",
  repoRoot: "C:/work/luna",
};

function runEvents(events: Parameters<typeof reduceOnboarding>[1][]): OnboardingState {
  return events.reduce(reduceOnboarding, ONBOARDING_INITIAL_STATE);
}

describe("onboarding chat script", () => {
  it("starts asking permission to look at the computer", () => {
    expect(ONBOARDING_INITIAL_STATE).toEqual({ step: "asking" });
  });

  it("moves from asking to scanning when the user allows a look", () => {
    expect(runEvents([{ type: "look" }])).toEqual({ step: "scanning" });
  });

  it("moves from asking to manual when the user prefers to choose", () => {
    expect(runEvents([{ type: "choose" }])).toEqual({ step: "manual" });
  });

  it("lists detected agents when at least one is installed", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "ready", agents: [CLAUDE_INSTALLED, COPILOT_MISSING] } },
    ]);
    expect(state).toEqual({
      step: "agents",
      agents: [CLAUDE_INSTALLED, COPILOT_MISSING],
    });
  });

  it("treats agents on hosts that cannot report installation as usable", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "ready", agents: [OPENCODE_UNKNOWN, COPILOT_MISSING] } },
    ]);
    expect(state).toEqual({ step: "agents", agents: [OPENCODE_UNKNOWN, COPILOT_MISSING] });
  });

  it("shows no-agents when every detected agent is not installed", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "ready", agents: [COPILOT_MISSING] } },
    ]);
    expect(state).toEqual({ step: "noAgents" });
  });

  it("shows no-agents when the scan finds no agents at all", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "ready", agents: [] } },
    ]);
    expect(state).toEqual({ step: "noAgents" });
  });

  it("shows an error when no host is online", () => {
    const state = runEvents([{ type: "look" }, { type: "scanned", scan: { status: "no_host" } }]);
    expect(state).toEqual({ step: "error", reason: "no_host" });
  });

  it("shows an error when the detection fails", () => {
    const state = runEvents([{ type: "look" }, { type: "scanned", scan: { status: "failed" } }]);
    expect(state).toEqual({ step: "error", reason: "failed" });
  });

  it("moves from error to manual when the user prefers to choose", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "failed" } },
      { type: "choose" },
    ]);
    expect(state).toEqual({ step: "manual" });
  });

  it("finishes on the chosen project from the agents step", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "ready", agents: [CLAUDE_INSTALLED] } },
      { type: "pickProject", project: LUNA_PROJECT },
    ]);
    expect(state).toEqual({
      step: "done",
      target: { kind: "project", project: LUNA_PROJECT },
    });
  });

  it("finishes on a folder picked from manual", () => {
    const state = runEvents([{ type: "choose" }, { type: "pickFolder" }]);
    expect(state).toEqual({ step: "done", target: { kind: "folder" } });
  });

  it("finishes on a project picked from manual", () => {
    const state = runEvents([{ type: "choose" }, { type: "pickProject", project: LUNA_PROJECT }]);
    expect(state).toEqual({
      step: "done",
      target: { kind: "project", project: LUNA_PROJECT },
    });
  });

  it("skips from every step that is not already done", () => {
    const steps: OnboardingState[] = [
      { step: "asking" },
      { step: "scanning" },
      { step: "error", reason: "no_host" },
      { step: "noAgents" },
      { step: "agents", agents: [CLAUDE_INSTALLED] },
      { step: "manual" },
    ];
    for (const state of steps) {
      expect(reduceOnboarding(state, { type: "skip" })).toEqual({
        step: "done",
        target: { kind: "skip" },
      });
    }
  });

  it("ignores a scan result that arrives before the user allowed a look", () => {
    const state = runEvents([
      { type: "scanned", scan: { status: "ready", agents: [CLAUDE_INSTALLED] } },
    ]);
    expect(state).toEqual({ step: "asking" });
  });

  it("ignores a second pick once the chat is done", () => {
    const state = runEvents([
      { type: "choose" },
      { type: "pickFolder" },
      { type: "pickProject", project: LUNA_PROJECT },
    ]);
    expect(state).toEqual({ step: "done", target: { kind: "folder" } });
  });

  it("does not offer folder or project picks from no-agents", () => {
    const state = runEvents([
      { type: "look" },
      { type: "scanned", scan: { status: "ready", agents: [] } },
      { type: "pickFolder" },
    ]);
    expect(state).toEqual({ step: "noAgents" });
  });
});
