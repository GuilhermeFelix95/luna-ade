import { describe, expect, it } from "vitest";
import { hasActiveAgentsInCwd } from "./active-workspace-agents";
import { buildBranchOptions } from "./branch-options";

describe("buildBranchOptions", () => {
  it("lists local branches first and tags remote-only ones", () => {
    const options = buildBranchOptions(
      [],
      [
        { name: "origin/dev", hasLocal: false, hasRemote: true },
        { name: "main", hasLocal: true, hasRemote: true },
        { name: "fix", hasLocal: true, hasRemote: false },
      ],
      "remote",
    );
    expect(options).toEqual([
      { id: "main", label: "main" },
      { id: "fix", label: "fix" },
      { id: "origin/dev", label: "origin/dev", description: "remote" },
    ]);
  });

  it("falls back to plain names when the daemon sends no details", () => {
    expect(buildBranchOptions(["a", "b"], undefined, "remote")).toEqual([
      { id: "a", label: "a" },
      { id: "b", label: "b" },
    ]);
  });
});

describe("hasActiveAgentsInCwd", () => {
  const agent = (cwd: string, status: string, perms = 0) => ({
    cwd,
    status,
    pendingPermissions: Array.from({ length: perms }, () => ({})),
  });

  it("is true for a running agent in the same cwd", () => {
    expect(hasActiveAgentsInCwd([agent("/a", "running")], "/a")).toBe(true);
  });
  it("is true for an idle agent waiting on a permission", () => {
    expect(hasActiveAgentsInCwd([agent("/a", "idle", 1)], "/a")).toBe(true);
  });
  it("ignores idle agents and other cwds", () => {
    expect(hasActiveAgentsInCwd([agent("/a", "idle"), agent("/b", "running")], "/a")).toBe(false);
  });
});
