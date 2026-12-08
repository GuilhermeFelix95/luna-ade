import { describe, expect, it } from "vitest";
import type { AgentProvider, ProviderSnapshotEntry } from "@getluna/protocol/agent-types";
import type { ProjectHostEntry, ProjectSummary } from "@/utils/projects";
import {
  deriveOnboardingProjects,
  deriveOnboardingScan,
  interpretInstallation,
  type OnboardingInstallationAnswer,
} from "./scan-model";

const CLAUDE_ANSWER: OnboardingInstallationAnswer = {
  state: "answered",
  installation: { status: "installed", version: "2.1.0" },
};

function providerEntry(provider: AgentProvider, overrides: Partial<ProviderSnapshotEntry> = {}) {
  return { provider, status: "ready", enabled: true, ...overrides } satisfies ProviderSnapshotEntry;
}

function host(overrides: Partial<ProjectHostEntry>): ProjectHostEntry {
  return {
    serverId: "local",
    projectId: "project-1",
    projectName: "luna",
    projectCustomName: null,
    serverName: "This computer",
    isOnline: true,
    repoRoot: "C:/work/luna",
    workspaceCount: 1,
    workspaces: [],
    ...overrides,
  };
}

function project(viewKey: string, hosts: ProjectHostEntry[]): ProjectSummary {
  return {
    viewKey,
    projectName: viewKey,
    hosts,
    totalWorkspaceCount: 0,
    hostCount: hosts.length,
    onlineHostCount: hosts.filter((entry) => entry.isOnline).length,
  };
}

describe("interpretInstallation", () => {
  it("reports an installed provider with its version", () => {
    expect(
      interpretInstallation({ inspection: { status: "installed", version: "2.1.0" } }),
    ).toEqual({ status: "installed", version: "2.1.0" });
  });

  it("reports an installed provider without a version as version null", () => {
    expect(interpretInstallation({ inspection: { status: "installed" } })).toEqual({
      status: "installed",
      version: null,
    });
  });

  it("reports a provider the host could not find as not installed", () => {
    expect(interpretInstallation({ inspection: { status: "not_installed" } })).toEqual({
      status: "not_installed",
    });
  });

  it("does not count an absent inspection as not installed", () => {
    expect(interpretInstallation({})).toEqual({ status: "unknown" });
    expect(interpretInstallation(null)).toEqual({ status: "unknown" });
  });

  it("does not count a provider's own inspection error as not installed", () => {
    expect(
      interpretInstallation({ inspection: { status: "error", message: "probe timed out" } }),
    ).toEqual({ status: "unknown" });
  });
});

describe("deriveOnboardingScan", () => {
  it("reports no host when no host is online", () => {
    expect(
      deriveOnboardingScan({ serverId: null, snapshot: { status: "loading" }, answers: new Map() }),
    ).toEqual({ status: "no_host" });
  });

  it("reports a failure when the providers snapshot fails", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: { status: "failed" },
        answers: new Map(),
      }),
    ).toEqual({ status: "failed" });
  });

  it("reports a failure when the host never reports the providers snapshot", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: { status: "unsupported" },
        answers: new Map(),
      }),
    ).toEqual({ status: "failed" });
  });

  it("waits while the providers snapshot is loading", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: { status: "loading" },
        answers: new Map(),
      }),
    ).toBeNull();
  });

  it("waits until every enabled provider has an installation answer", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: { status: "ready", entries: [providerEntry("claude"), providerEntry("codex")] },
        answers: new Map([["claude", CLAUDE_ANSWER]]),
      }),
    ).toBeNull();
  });

  it("lists enabled providers with their labels and installation", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: {
          status: "ready",
          entries: [
            providerEntry("claude", { label: "Claude Code" }),
            providerEntry("codex"),
            providerEntry("copilot", { enabled: false }),
          ],
        },
        answers: new Map<AgentProvider, OnboardingInstallationAnswer>([
          ["claude", CLAUDE_ANSWER],
          ["codex", { state: "answered", installation: { status: "not_installed" } }],
        ]),
      }),
    ).toEqual({
      status: "ready",
      agents: [
        {
          provider: "claude",
          label: "Claude Code",
          installation: { status: "installed", version: "2.1.0" },
        },
        { provider: "codex", label: "codex", installation: { status: "not_installed" } },
      ],
    });
  });

  it("reports a failure when any installation request failed", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: { status: "ready", entries: [providerEntry("claude"), providerEntry("codex")] },
        answers: new Map<AgentProvider, OnboardingInstallationAnswer>([
          ["claude", CLAUDE_ANSWER],
          ["codex", { state: "failed" }],
        ]),
      }),
    ).toEqual({ status: "failed" });
  });

  it("reports an empty agent list when no provider is enabled", () => {
    expect(
      deriveOnboardingScan({
        serverId: "local",
        snapshot: { status: "ready", entries: [providerEntry("claude", { enabled: false })] },
        answers: new Map(),
      }),
    ).toEqual({ status: "ready", agents: [] });
  });
});

describe("deriveOnboardingProjects", () => {
  it("keeps the order of the project list and uses the custom name when set", () => {
    const projects = deriveOnboardingProjects([
      {
        ...project("luna", [host({ projectId: "p-luna" })]),
        projectCustomName: "Luna ADE",
      },
      project("api", [host({ projectId: "p-api", repoRoot: "C:/work/api" })]),
    ]);
    expect(projects).toEqual([
      {
        key: "luna",
        label: "Luna ADE",
        serverId: "local",
        projectId: "p-luna",
        repoRoot: "C:/work/luna",
      },
      {
        key: "api",
        label: "api",
        serverId: "local",
        projectId: "p-api",
        repoRoot: "C:/work/api",
      },
    ]);
  });

  it("opens each project on its first online host and skips projects with none online", () => {
    const projects = deriveOnboardingProjects([
      project("site", [host({ serverId: "remote", isOnline: false })]),
      project("api", [
        host({ serverId: "remote", isOnline: false, repoRoot: "/srv/api" }),
        host({ serverId: "local", repoRoot: "C:/work/api" }),
      ]),
    ]);
    expect(projects.map((item) => [item.key, item.serverId, item.repoRoot])).toEqual([
      ["api", "local", "C:/work/api"],
    ]);
  });

  it("offers at most three projects", () => {
    const projects = deriveOnboardingProjects(
      ["a", "b", "c", "d"].map((key) => project(key, [host({ projectId: key })])),
    );
    expect(projects.map((item) => item.key)).toEqual(["a", "b", "c"]);
  });
});
